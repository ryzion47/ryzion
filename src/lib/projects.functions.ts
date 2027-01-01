import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";
import { generateClientPin, isWeakClientPin, pinsEqual } from "@/lib/client-pin";
import type { SignableAsset } from "./storage/sign-client-photos";
import type { Loose } from "./db-loose";

/**
 * Ensures the notes JSON carries a strong, server-generated client_pin.
 *
 * Two modes, because the create and update paths need different guarantees:
 *
 * - `mode: "ensure"` (createProject): the project MUST end up with a PIN. A null / non-JSON
 *   `raw`, an absent PIN, or a weak one all get a fresh CSPRNG PIN. Every new project gets
 *   a strong unique secret regardless of what the client sent — this is the F2 fix.
 *
 * - `mode: "harden"` (updateProject): only *upgrade* a PIN that is present AND weak.
 *   Crucially it does NOT inject a PIN when the field is absent — an update that doesn't
 *   echo client_pin (a rename, a status change) must leave the stored PIN alone, not
 *   silently rotate it. So a studio can never hand-save "0000", but ordinary edits are
 *   left untouched.
 *
 * Either way, every other field the caller put in `notes` is preserved.
 */
export function withServerPin(raw: string | null, mode: "ensure" | "harden"): string | null {
  let parsed: Record<string, unknown> = {};
  let wasObject = false;
  if (raw) {
    try {
      const p = JSON.parse(raw);
      if (p && typeof p === "object" && !Array.isArray(p)) {
        parsed = p as Record<string, unknown>;
        wasObject = true;
      } else {
        parsed = { legacyText: String(raw) };
      }
    } catch {
      parsed = { legacyText: raw };
    }
  }

  const existing = parsed.client_pin;
  const hasPin = typeof existing === "string";

  if (mode === "harden") {
    // Leave non-JSON / no-pin updates exactly as they arrived — do not rotate the PIN.
    if (!wasObject || !hasPin) return raw;
    if (!isWeakClientPin(existing as string)) return raw;
    parsed.client_pin = generateClientPin();
    return JSON.stringify(parsed);
  }

  // mode === "ensure"
  if (!hasPin || isWeakClientPin(existing as string)) {
    parsed.client_pin = generateClientPin();
  }
  return JSON.stringify(parsed);
}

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
      supabase.from("project_team_members").select("project_id"),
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

/** Mirrors the CHECK constraint on calendar_events.event_type (20260717005624). */
const CALENDAR_EVENT_TYPES = new Set(["shoot", "meeting", "wedding", "delivery", "call", "other"]);

export const createProject = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(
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

    // Server-side cap. Counted here, at the insert, because a client-side check
    // is bypassable by calling this function directly — that was QA-001.
    const { assertWithinLimit } = await import("./subscription.server");
    await assertWithinLimit(context.userId, "events");

    // The client-portal PIN is generated HERE, server-side, and stamped into the notes
    // blob regardless of what the client sent. The create form used to seed it as "0000"
    // on every project (F2): a shared, guessable default guarding an unauthenticated,
    // RLS-bypassing gallery. The rest of the client's notes JSON (schedule, payments, gst…)
    // is preserved; only client_pin is overwritten.
    const notes = withServerPin(data.notes ?? null, "ensure");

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
        notes,
      })
      .select("*")
      .single();
    if (error) throw new Error(error.message);

    // Put the project on the calendar. This never happened before — only the
    // proposal-to-project path created an event — so a project made directly from the
    // Projects page simply never appeared in the calendar.
    if (row?.event_date) {
      // Don't duplicate. Re-saving a project, or a proposal conversion that already made
      // the event, must not leave two entries on the same day for the same project.
      const { data: existing } = await context.supabase
        .from("calendar_events")
        .select("id")
        .eq("owner_id", context.userId)
        .eq("project_id", row.id)
        .maybeSingle();

      if (!existing) {
        const { error: calErr } = await context.supabase.from("calendar_events").insert({
          owner_id: context.userId,
          project_id: row.id,
          title: row.name,
          description: `${row.type ?? "Event"} — created from Projects.`,
          // calendar_events.event_type is CHECK-constrained to this exact set, so a
          // project type like "Portrait" or "Corporate" has to fall back rather than
          // being passed through and failing the insert.
          event_type: CALENDAR_EVENT_TYPES.has(String(row.type ?? "").toLowerCase())
            ? String(row.type).toLowerCase()
            : "other",
          starts_at: `${row.event_date}T09:00:00Z`,
          all_day: true,
        });
        // A calendar entry is a convenience, not part of the project's correctness —
        // surface it but don't fail the create and lose the project the user just made.
        if (calErr) console.error("[projects] calendar event not created:", calErr);
      }
    }

    return row as ProjectRow;
  });

export const updateProject = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(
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
    // Stop a weak PIN being hand-saved through the notes editor, without rotating the PIN
    // on edits that don't touch it. RLS still scopes the update to the caller's own rows.
    if (patch.notes !== undefined) {
      patch.notes = withServerPin(patch.notes ?? null, "harden");
    }
    const { data: row, error } = await context.supabase
      .from("projects")
      .update(patch)
      .eq("id", id)
      .select("*")
      .single();
    if (error) throw new Error(error.message);
    // A split marked received (or back to pending) here shows on the Clients page and the
    // client's proposal too, not only in this project (QA 25 Dec, ISSUE-052).
    if (patch.notes !== undefined) {
      try {
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { syncMilestonesFromProject } = await import("./project-plan.server");
        await syncMilestonesFromProject(supabaseAdmin, row as Loose);
      } catch (err) {
        console.warn("[projects] milestone sync failed:", (err as Error)?.message);
      }
    }
    return row as ProjectRow;
  });

export const deleteProject = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((i: { id: string }) => i)
  .handler(async ({ context, data }) => {
    const { assertStaffCanMutate } = await import("./staff-guard.server");
    await assertStaffCanMutate(context.userId, "delete this project");

    // Authorize against the RLS-scoped client: this read only returns the project when the
    // caller may see it in their org, so a found row means they're allowed to delete it.
    const { data: proj, error: readErr } = await context.supabase
      .from("projects")
      .select("id")
      .eq("id", data.id)
      .maybeSingle();
    if (readErr) throw new Error(readErr.message);
    if (!proj) {
      throw new Error("Project not found, or you don't have permission to delete it.");
    }

    // Delete via service role once authorized. The RLS DELETE path was silently removing 0
    // rows for authorized owners (a current_org()/policy mismatch, worse on an env whose
    // migrations have drifted), so the delete "did nothing". getProjectDetails already reads
    // owner-scoped data this same way; mirror it so delete is deterministic across envs.
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin.from("projects").delete().eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const getProjectDetails = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator((i: { projectId: string }) => z.object({ projectId: z.string().uuid() }).parse(i))
  .handler(async ({ context, data }) => {
    const { supabase } = context;
    // Authorization gate: `projects` RLS is org-scoped, so this succeeds only if the caller
    // may see the project. Everything below is gated on it.
    const [projRes, teamRes] = await Promise.all([
      supabase.from("projects").select("*").eq("id", data.projectId).maybeSingle(),
      supabase
        .from("project_team_members")
        .select("member_id, team_members(*)")
        .eq("project_id", data.projectId),
    ]);

    if (projRes.error) throw new Error(projRes.error.message);
    if (!projRes.data) throw new Error("Project not found");

    // gallery_albums is owner-scoped by RLS (owner_id = auth.uid()). Under superadmin
    // impersonation the RLS-scoped `context.supabase` is authed as the SUPERADMIN (the real
    // JWT), not the impersonated user, so an owner-scoped read returns nothing — which is why
    // a studio owner's own photos vanished when viewed through impersonation. Read via service
    // role scoped explicitly to `context.userId` (the ACTIVE identity — the impersonated user
    // when impersonating, otherwise the caller themselves). This reproduces the exact
    // owner-only visibility with the correct identity; a caller can still only ever see albums
    // their active identity owns.
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: albums } = await supabaseAdmin
      .from("gallery_albums")
      .select("*")
      .eq("project_id", data.projectId)
      .eq("owner_id", context.userId);

    const team = (teamRes.data ?? []).map((t: any) => t.team_members).filter(Boolean);

    // Signed before the plan was written at signing: build it once from the signed proposal.
    const { ensureProjectPlan } = await import("./project-plan.server");
    const project = await ensureProjectPlan(supabaseAdmin, projRes.data);
    const { sortFolders } = await import("./storage/file-order");

    return {
      project: project as ProjectRow,
      // Folder name order ("1- Haldi" … "10- Reception"); the Photos tab can re-sort.
      albums: sortFolders(albums ?? []),
      team,
    };
  });

export const allocateTeamMemberToProject = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((i: { projectId: string; memberId: string }) =>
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
  .validator((i: { projectId: string; memberId: string }) =>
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

/**
 * Resolves a project's client PIN and verifies the supplied one.
 *
 * Fails closed: a project with no configured PIN is not accessible. The previous
 * `expectedPin = "0000"` default meant any project without a PIN in `notes` was
 * readable by anyone who could guess its UUID.
 *
 * Shared by getClientProjectDetails, toggleClientPhotoStar and setClientPhotoPick so the anonymous
 * client-portal surface has exactly one gate.
 */
async function assertClientPin(supabaseAdmin: any, projectId: string, pin: string | undefined) {
  const { data: proj, error } = await supabaseAdmin
    .from("projects")
    .select("*")
    .eq("id", projectId)
    .maybeSingle();

  let expectedPin: string | null = null;
  try {
    if (proj?.notes) {
      const parsed = JSON.parse(proj.notes);
      if (parsed && typeof parsed === "object" && parsed.client_pin) {
        expectedPin = String(parsed.client_pin);
      }
    }
  } catch {
    /* notes is not JSON — treated as no PIN configured */
  }

  // The device's saved pass (see portal-access.server) or the PIN itself. Constant-time compares,
  // so a wrong PIN doesn't leak, through timing, how many leading digits matched.
  const { isPortalPass, verifyPortalPass } = await import("./portal-access.server");
  const usingPass = isPortalPass(pin);
  const ok =
    !!proj &&
    !!expectedPin &&
    !!pin &&
    (usingPass ? verifyPortalPass(pin, projectId, expectedPin) : pinsEqual(pin, expectedPin));
  if (ok) return proj;

  // An expired or signed-out pass isn't a guess: send the couple back to the PIN screen.
  if (usingPass) throw new Error("PASS_EXPIRED");

  // Only FAILED/missing attempts consume the brute-force budget. The client portal is paginated —
  // a valid viewer makes many authenticated reads (one per scrolled page, plus lightbox prefetch) —
  // and those must never be throttled. Rate-limiting every read (not just guesses) made a large
  // gallery go blank after ~20 fetches because the signed-URL pages started being rejected.
  // Wrong guesses had no real limit (shared 20/hour form bucket) (QA 25 Dec, ISSUE-070).
  const { enforce, clientIpFromRequest } = await import("./rate-limit.server");
  const { getRequest } = await import("@tanstack/react-start/server");
  let ip = "unknown";
  try {
    ip = clientIpFromRequest(getRequest());
  } catch {
    /* no request context (tests) */
  }
  const [device, daily] = await Promise.all([
    enforce("client_pin", `${projectId}:${ip}`),
    enforce("client_pin_daily", projectId),
  ]);
  const blocked = !device.allowed ? device : !daily.allowed ? daily : null;
  if (blocked) {
    const mins = Math.max(1, Math.ceil(blocked.retryAfter / 60));
    throw new Error(
      `TOO_MANY_ATTEMPTS: Too many wrong PINs. Try again in ${mins} minute${mins === 1 ? "" : "s"}, or ask your studio for the PIN.`,
    );
  }

  if (error || !proj) throw new Error("Project not found");
  if (!expectedPin) throw new Error("PIN_NOT_SET");
  throw new Error(`INVALID_PIN:${Math.min(device.remaining, daily.remaining)}`);
}

/** Lightweight photo metadata for the grid — no signed URLs (those come per page, on scroll). */
type ClientPhotoMeta = {
  id: string;
  album_id: string | null;
  starred: boolean | null;
  /** Who picked it (photo-picks.ts). Absent on an environment that hasn't run the migration. */
  bride_pick?: boolean | null;
  groom_pick?: boolean | null;
  original_name: string | null;
  mime: string | null;
  /** File size, so a folder download can say how big it is and split it into parts. */
  bytes: number | null;
  width: number | null;
  height: number | null;
  created_at: string | null;
  /** Display width ÷ height for the uncropped gallery; null until the thumbnail exists. */
  ratio?: number | null;
};

export const getClientProjectDetails = createServerFn({ method: "POST" })
  .validator((i: { projectId: string; pin?: string }) =>
    z.object({ projectId: z.string().uuid(), pin: z.string().optional() }).parse(i),
  )
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const pinned = await assertClientPin(supabaseAdmin, data.projectId, data.pin);
    // A booking signed before the plan was written at signing gets it now, so the client sees
    // their real payment plan instead of the whole amount as due (QA 25 Dec, ISSUE-069).
    const { ensureProjectPlan } = await import("./project-plan.server");
    const proj = await ensureProjectPlan(supabaseAdmin, pinned);

    // Albums first, then only THIS project's photos, scoped by album — not the studio's whole
    // library. We return lightweight metadata (no signed URLs): a big wedding has thousands of
    // photos and signing every URL up front is exactly what made the gallery load slowly and only
    // half-fill. The grid fetches signed URLs a page at a time, on scroll, via getClientAlbumPhotos
    // (Pixieset-style). Ordering here MUST match that endpoint so page indices line up.
    const albumsRes = await supabaseAdmin
      .from("gallery_albums")
      .select("*")
      .eq("project_id", data.projectId);
    // The couple sees folders in name order, numbers compared as numbers ("1- Haldi", "2- Bride" …
    // "10- Reception"), the same order as their selections page.
    const { sortFolders } = await import("./storage/file-order");
    const albums = sortFolders(albumsRes.data ?? []);
    const albumIds = albums.map((a) => a.id);

    let assets: ClientPhotoMeta[] = [];
    if (albumIds.length > 0) {
      // Every photo, a page at a time: one select stops at 1000 rows, which left a wedding's later
      // folders ("6- Pradhanam", "7- Wedding") showing 0 photos once the earlier ones held 1000.
      const { selectAllPages } = await import("./storage/select-all");
      const readAll = (columns: string) =>
        selectAllPages<ClientPhotoMeta & { derivatives?: unknown }>((from, to, withCount) =>
          supabaseAdmin
            .from("storage_assets")
            .select(columns, withCount ? { count: "exact" } : undefined)
            .in("album_id", albumIds)
            // Photos only: a stray non-image (uploaded before uploads were filtered) showed the
            // couple a broken "photo" they could star (QA 24 Dec, ISSUE-011). Must match the
            // filter in getClientAlbumPhotos so tiles and signed pages line up.
            .like("mime", "image/%")
            .order("created_at", { ascending: true })
            .order("id", { ascending: true })
            .range(from, to),
        );
      const base =
        "id,album_id,starred,original_name,mime,bytes,width,height,created_at,derivatives";
      // With who picked each photo. Before the pick migration has run on an environment the
      // columns don't exist yet: read without them (old stars then show as both) rather than
      // failing to open the whole portal.
      const { isMissingPickColumn } = await import("./photo-picks");
      let assetRows: (ClientPhotoMeta & { derivatives?: unknown })[];
      try {
        assetRows = await readAll(`${base},bride_pick,groom_pick`);
      } catch (err) {
        if (!isMissingPickColumn(err instanceof Error ? err.message : String(err))) throw err;
        assetRows = await readAll(base);
      }
      // Camera file order (DSC_0001, DSC_0002 …) — the SAME order getClientAlbumPhotos signs its
      // pages in. If the two differ, a tile on screen waits for a page that isn't loaded yet and
      // shimmers until the client scrolls further.
      const { compareFileOrder } = await import("./storage/file-order");
      const { aspectRatioOf } = await import("./storage/aspect");
      // Each photo's shape for the uncropped gallery. The derivative map (internal storage keys)
      // is dropped: this response goes to an anonymous, PIN-only visitor.
      assets = assetRows
        .map(({ derivatives, ...rest }) => ({
          ...rest,
          ratio: aspectRatioOf({ derivatives, ...rest }),
        }))
        .sort(compareFileOrder);
    }

    // Whose studio this is. The client reached this page through the studio's own link and
    // PIN, so the studio's name and logo are exactly what they should see at the top —
    // before this, every studio's portal was branded "Ryzion". The organization comes off
    // the project row that the PIN already proved access to, never from the request.
    const { resolveOrgBranding } = await import("./branding.functions");
    const { clientDownloadsEnabled } = await import("./client-downloads.server");
    const [studio, downloads] = await Promise.all([
      resolveOrgBranding(supabaseAdmin, proj.organization_id),
      // Whether the portal shows download buttons: the studio's switch, and zero-egress delivery.
      clientDownloadsEnabled(supabaseAdmin, proj.organization_id),
    ]);

    // A PIN unlock hands back a signed 30-day pass for this device to keep instead of the PIN;
    // a pass unlock keeps its own expiry, so visiting doesn't extend it (ISSUE-070).
    const { isPortalPass, signPortalPass } = await import("./portal-access.server");
    let pinNow: string | null = null;
    let publicNotes = proj.notes;
    try {
      const parsed = proj.notes ? JSON.parse(proj.notes) : null;
      if (parsed && typeof parsed === "object") {
        pinNow = parsed.client_pin ? String(parsed.client_pin) : null;
        // The PIN never goes back down the wire: a saved pass must not reveal it.
        delete parsed.client_pin;
        publicNotes = JSON.stringify(parsed);
      }
    } catch {
      /* notes not JSON */
    }
    const pass =
      data.pin && !isPortalPass(data.pin) && pinNow ? signPortalPass(data.projectId, pinNow) : null;

    // Bride and groom picks, when the studio has switched them on for this project; otherwise
    // the couple get the one star they always had.
    const { pickModeOf } = await import("./photo-picks");

    return {
      project: { ...proj, notes: publicNotes },
      albums,
      assets,
      studio,
      pass,
      downloads,
      pickMode: pickModeOf(proj.notes),
    };
  });

/**
 * What a shared client-portal link shows in a WhatsApp/iMessage card before the PIN: the
 * project's name (usually the couple), type and date, the studio's name, and whether a cover
 * photo exists (served by /api/public/client-cover/$projectId). Anonymous by design, like the
 * link itself; it returns nothing else about the project: no PIN, notes, money or photo list.
 */
export const getClientPortalPreview = createServerFn({ method: "GET" })
  .validator((i: { projectId: string }) => z.object({ projectId: z.string().uuid() }).parse(i))
  .handler(async ({ data }): Promise<import("./client-portal-meta").ClientPortalPreview | null> => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { pickClientCover } = await import("./storage/client-cover");
    // The cover doesn't need the project row, so both start together; only the studio name waits.
    const [{ data: proj }, cover] = await Promise.all([
      supabaseAdmin
        .from("projects")
        .select("name,type,event_date,organization_id")
        .eq("id", data.projectId)
        .maybeSingle(),
      pickClientCover(supabaseAdmin, data.projectId).catch(() => null),
    ]);
    if (!proj) return null;

    const { resolveOrgBranding } = await import("./branding.functions");
    const studio = await resolveOrgBranding(supabaseAdmin, proj.organization_id).catch(() => null);
    return {
      name: proj.name ?? null,
      type: proj.type ?? null,
      eventDate: proj.event_date ?? null,
      studioName: studio?.name ?? null,
      cover: cover ? { ratio: cover.ratio, version: cover.id.slice(0, 8) } : null,
    };
  });

/**
 * One page of signed photo URLs for an album in the client portal. The grid calls this as the
 * viewer scrolls (offset/limit), so only the photos on screen are ever signed — the whole album is
 * never loaded up front. Re-proves the PIN (anonymous endpoint) and confirms the album belongs to
 * the project before signing anything.
 */
export const getClientAlbumPhotos = createServerFn({ method: "POST" })
  .validator(
    (i: {
      projectId: string;
      pin?: string;
      albumId: string;
      offset?: number;
      limit?: number;
      ids?: string[];
    }) =>
      z
        .object({
          projectId: z.string().uuid(),
          pin: z.string().optional(),
          albumId: z.string().uuid(),
          offset: z.number().int().min(0).default(0),
          limit: z.number().int().min(1).max(60).default(24),
          /** Sign these photos instead of a page: a "Bride's picks" view is spread over the folder. */
          ids: z.array(z.string().uuid()).min(1).max(60).optional(),
        })
        .parse(i),
  )
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    await assertClientPin(supabaseAdmin, data.projectId, data.pin);

    // The album must belong to the project the PIN just unlocked — never trust a bare albumId.
    const { data: album } = await supabaseAdmin
      .from("gallery_albums")
      .select("id")
      .eq("id", data.albumId)
      .eq("project_id", data.projectId)
      .maybeSingle();
    if (!album) throw new Error("Album not found");

    // Camera file order (DSC_0001, DSC_0002 …), the same as the studio sees — not upload order.
    const { assetIdsInFileOrder, inIdOrder } = await import("./storage/file-order");
    const ids = await assetIdsInFileOrder(supabaseAdmin, (q) =>
      q.eq("album_id", data.albumId).like("mime", "image/%"),
    );
    // Requested photos are kept only if they are in this folder, in folder order.
    const wanted = data.ids ? new Set(data.ids) : null;
    const pageIds = wanted
      ? ids.filter((id) => wanted.has(id))
      : ids.slice(data.offset, data.offset + data.limit);
    const { data: rows } = pageIds.length
      ? await supabaseAdmin
          .from("storage_assets")
          .select("id,path,mime,bytes,derivatives")
          .in("id", pageIds)
      : { data: [] };

    const { signClientPhotos } = await import("./storage/sign-client-photos");
    // No originals in the grid: they come only from getClientDownloadUrls, which checks the
    // studio's download switch and that delivery is zero-egress.
    const photos = await signClientPhotos(inIdOrder(pageIds, (rows ?? []) as SignableAsset[]), {
      includeOriginal: false,
    });
    return { photos, total: ids.length, offset: data.offset };
  });

/**
 * Full-resolution originals for the client to save: one photo, or a batch of a folder ZIP.
 *
 * Every URL is on the Cloudflare media Worker, so downloads cost no B2 egress (see
 * client-downloads.server). Refused with DOWNLOADS_OFF when the studio has switched downloads off
 * or the Worker isn't configured. Ids outside this project's folders, and non-photos, are dropped.
 */
export const getClientDownloadUrls = createServerFn({ method: "POST" })
  .validator((i: { projectId: string; pin?: string; assetIds: string[] }) =>
    z
      .object({
        projectId: z.string().uuid(),
        pin: z.string().optional(),
        assetIds: z.array(z.string().uuid()).min(1).max(60),
      })
      .parse(i),
  )
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const proj = await assertClientPin(supabaseAdmin, data.projectId, data.pin);

    const { clientDownloadsEnabled } = await import("./client-downloads.server");
    if (!(await clientDownloadsEnabled(supabaseAdmin, proj.organization_id))) {
      throw new Error("DOWNLOADS_OFF");
    }

    const { enforce, clientIpFromRequest } = await import("./rate-limit.server");
    const { getRequest } = await import("@tanstack/react-start/server");
    let ip = "unknown";
    try {
      ip = clientIpFromRequest(getRequest());
    } catch {
      /* no request context (tests) */
    }
    const limit = await enforce("client_download", `${data.projectId}:${ip}`);
    if (!limit.allowed) {
      const minutes = Math.max(1, Math.ceil(limit.retryAfter / 60));
      throw new Error(
        `DOWNLOADS_PAUSED: Too many downloads from this device. Try again in ${minutes} minute${minutes === 1 ? "" : "s"}.`,
      );
    }

    const { data: albums } = await supabaseAdmin
      .from("gallery_albums")
      .select("id")
      .eq("project_id", data.projectId);
    const albumIds = (albums ?? []).map((a: { id: string }) => a.id);
    if (albumIds.length === 0) return { urls: {} as Record<string, string> };

    const { data: rows } = await supabaseAdmin
      .from("storage_assets")
      .select("id,path")
      .in("id", data.assetIds)
      .in("album_id", albumIds)
      .like("mime", "image/%");

    const { getStorageProvider } = await import("../storage/storage.service");
    const { CLIENT_PHOTO_URL_TTL } = await import("./storage/sign-client-photos");
    const provider = await getStorageProvider();
    const urls: Record<string, string> = {};
    await Promise.all(
      ((rows ?? []) as { id: string; path: string }[]).map(async (r) => {
        try {
          urls[r.id] = (await provider.signGet(r.path, CLIENT_PHOTO_URL_TTL)).url;
        } catch {
          /* left out; the browser reports it as skipped */
        }
      }),
    );
    return { urls };
  });

/**
 * The couple's star on one photo, on a project without bride and groom picks. Anonymous by
 * design: the portal is PIN-gated, so the PIN is proved again and the photo must be in one of
 * this project's folders. Taking a star off also clears any bride/groom picks the photo kept from
 * a time picks were on, so switching picks on again doesn't bring the photo back.
 */
export const toggleClientPhotoStar = createServerFn({ method: "POST" })
  .validator((i: { assetId: string; starred: boolean; projectId: string; pin?: string }) =>
    z
      .object({
        assetId: z.string().uuid(),
        starred: z.boolean(),
        projectId: z.string().uuid(),
        pin: z.string().optional(),
      })
      .parse(i),
  )
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    // This endpoint is anonymous by design (the client portal is PIN-gated), so it
    // must re-prove the PIN and confirm the asset actually belongs to that project.
    await assertClientPin(supabaseAdmin, data.projectId, data.pin);

    const { data: albums } = await supabaseAdmin
      .from("gallery_albums")
      .select("id")
      .eq("project_id", data.projectId);

    const albumIds = (albums ?? []).map((a: { id: string }) => a.id);
    if (albumIds.length === 0) throw new Error("Asset does not belong to this project");

    const { isMissingPickColumn } = await import("./photo-picks");
    const write = (values: Record<string, boolean>) =>
      supabaseAdmin
        .from("storage_assets")
        // eslint-disable-next-line @typescript-eslint/no-explicit-any -- pick columns aren't in the generated types yet
        .update(values as any)
        .eq("id", data.assetId)
        .in("album_id", albumIds)
        .select("id");
    let { data: rows, error } = await write(
      data.starred ? { starred: true } : { starred: false, bride_pick: false, groom_pick: false },
    );
    // Before the pick migration has run there are no picks to clear.
    if (error && isMissingPickColumn(error.message)) {
      ({ data: rows, error } = await write({ starred: data.starred }));
    }

    if (error) throw new Error(error.message);
    if (!rows || rows.length === 0) throw new Error("Asset does not belong to this project");
    return { ok: true };
  });

/**
 * Switches bride and groom picks on or off for one of the studio's projects (photo-picks.ts).
 * Switching on carries over every photo the couple starred while picks were off, as picked by
 * both of them (the migration's rule), so no selection is lost.
 */
export const setProjectPickMode = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((i: { projectId: string; enabled: boolean }) =>
    z.object({ projectId: z.string().uuid(), enabled: z.boolean() }).parse(i),
  )
  .handler(async ({ context, data }) => {
    // The caller's own project: RLS scopes both the read and the write, as in updateProject.
    const { data: proj, error } = await context.supabase
      .from("projects")
      .select("id,notes")
      .eq("id", data.projectId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!proj) throw new Error("Project not found");

    const { notesWithPickMode, isMissingPickColumn } = await import("./photo-picks");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    if (data.enabled) {
      // Not before the pick migration has run: the couple would see Bride and Groom buttons that
      // can't save.
      const { error: probeErr } = await supabaseAdmin
        .from("storage_assets")
        // eslint-disable-next-line @typescript-eslint/no-explicit-any -- pick columns aren't in the generated types yet
        .select("id,bride_pick" as any)
        .limit(1);
      if (probeErr && isMissingPickColumn(probeErr.message)) {
        throw new Error(
          "Bride and groom picks need a database update first (migration 20261231140000).",
        );
      }
      if (probeErr) throw new Error(probeErr.message);
    }

    const notes = notesWithPickMode(proj.notes, data.enabled);
    const { data: saved, error: saveErr } = await context.supabase
      .from("projects")
      .update({ notes })
      .eq("id", data.projectId)
      .select("id");
    if (saveErr) throw new Error(saveErr.message);
    if (!saved?.length) throw new Error("Project not found");

    let carried = 0;
    if (data.enabled) {
      const { data: albums } = await supabaseAdmin
        .from("gallery_albums")
        .select("id")
        .eq("project_id", data.projectId);
      const albumIds = (albums ?? []).map((a: { id: string }) => a.id);
      if (albumIds.length > 0) {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any -- pick columns aren't in the generated types yet
        const assets = supabaseAdmin.from("storage_assets") as any;
        const { data: rows, error: carryErr } = await assets
          .update({ bride_pick: true, groom_pick: true })
          .in("album_id", albumIds)
          .eq("starred", true)
          .eq("bride_pick", false)
          .eq("groom_pick", false)
          .select("id");
        if (carryErr) throw new Error(carryErr.message);
        carried = rows?.length ?? 0;
      }
    }
    return { enabled: data.enabled, notes, carried };
  });

/**
 * The bride's or the groom's pick on one photo (photo-picks.ts). Anonymous by design: the portal
 * is PIN-gated, so the PIN is proved again and the photo must be in one of this project's folders.
 * Each person's pick is its own column, so the two of them picking at once on two phones can't
 * undo each other; a trigger keeps `starred` as "either of them picked it".
 */
export const setClientPhotoPick = createServerFn({ method: "POST" })
  .validator(
    (i: {
      assetId: string;
      who: "bride" | "groom";
      picked: boolean;
      projectId: string;
      pin?: string;
    }) =>
      z
        .object({
          assetId: z.string().uuid(),
          who: z.enum(["bride", "groom"]),
          picked: z.boolean(),
          projectId: z.string().uuid(),
          pin: z.string().optional(),
        })
        .parse(i),
  )
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const proj = await assertClientPin(supabaseAdmin, data.projectId, data.pin);

    // Only on a project where the studio has switched picks on; the star is for the others.
    const { PICK_COLUMN, isMissingPickColumn, pickModeOf } = await import("./photo-picks");
    if (!pickModeOf(proj.notes)) {
      throw new Error("Bride and groom picks are off for this project.");
    }

    const { data: albums } = await supabaseAdmin
      .from("gallery_albums")
      .select("id")
      .eq("project_id", data.projectId);
    const albumIds = (albums ?? []).map((a: { id: string }) => a.id);
    if (albumIds.length === 0) throw new Error("Asset does not belong to this project");

    const { data: rows, error } = await supabaseAdmin
      .from("storage_assets")
      // eslint-disable-next-line @typescript-eslint/no-explicit-any -- pick columns aren't in the generated types yet
      .update({ [PICK_COLUMN[data.who]]: data.picked } as any)
      .eq("id", data.assetId)
      .in("album_id", albumIds)
      .like("mime", "image/%")
      .select("id,bride_pick,groom_pick,starred");

    if (error) {
      if (isMissingPickColumn(error.message)) {
        throw new Error("Bride and groom picks aren't switched on yet. Please ask your studio.");
      }
      throw new Error(error.message);
    }
    const row = (rows as unknown as { bride_pick: boolean; groom_pick: boolean }[] | null)?.[0];
    if (!row) throw new Error("Asset does not belong to this project");
    return { bride_pick: row.bride_pick, groom_pick: row.groom_pick };
  });
