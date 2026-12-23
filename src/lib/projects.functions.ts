import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";
import { generateClientPin, isWeakClientPin, pinsEqual } from "@/lib/client-pin";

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

    return {
      project: projRes.data as ProjectRow,
      albums: albums ?? [],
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
 * Shared by getClientProjectDetails and toggleClientPhotoStar so the anonymous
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

  // Constant-time compare so a wrong PIN doesn't leak, through timing, how many leading digits matched.
  const ok = !!proj && !!expectedPin && !!pin && pinsEqual(pin, expectedPin);
  if (ok) return proj;

  // Only FAILED/missing attempts consume the brute-force budget. The client portal is paginated —
  // a valid viewer makes many authenticated reads (one per scrolled page, plus lightbox prefetch) —
  // and those must never be throttled. Rate-limiting every read (not just guesses) made a large
  // gallery go blank after ~20 fetches because the signed-URL pages started being rejected.
  const { enforce } = await import("./rate-limit.server");
  const hit = await enforce("public_form", `client-pin:${projectId}`);
  if (!hit.allowed) throw new Error(`Too many attempts. Try again in ${hit.retryAfter}s.`);

  if (error || !proj) throw new Error("Project not found");
  if (!expectedPin) throw new Error("PIN_NOT_SET");
  throw new Error("INVALID_PIN");
}

/** Lightweight photo metadata for the grid — no signed URLs (those come per page, on scroll). */
type ClientPhotoMeta = {
  id: string;
  album_id: string | null;
  starred: boolean | null;
  original_name: string | null;
  mime: string | null;
  width: number | null;
  height: number | null;
  created_at: string | null;
  /** Display width ÷ height for the uncropped gallery; null until the thumbnail exists. */
  ratio?: number | null;
};

/** The columns signClientPhotos needs to produce a photo's thumb/preview/original URLs. */
type SignableAsset = {
  id: string;
  path: string;
  mime: string | null;
  bytes: number | null;
  derivatives: unknown;
};

export const getClientProjectDetails = createServerFn({ method: "POST" })
  .validator((i: { projectId: string; pin?: string }) =>
    z.object({ projectId: z.string().uuid(), pin: z.string().optional() }).parse(i),
  )
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const proj = await assertClientPin(supabaseAdmin, data.projectId, data.pin);

    // Albums first, then only THIS project's photos, scoped by album — not the studio's whole
    // library. We return lightweight metadata (no signed URLs): a big wedding has thousands of
    // photos and signing every URL up front is exactly what made the gallery load slowly and only
    // half-fill. The grid fetches signed URLs a page at a time, on scroll, via getClientAlbumPhotos
    // (Pixieset-style). Ordering here MUST match that endpoint so page indices line up.
    const albumsRes = await supabaseAdmin
      .from("gallery_albums")
      .select("*")
      .eq("project_id", data.projectId);
    const albums = albumsRes.data ?? [];
    const albumIds = albums.map((a) => a.id);

    let assets: ClientPhotoMeta[] = [];
    if (albumIds.length > 0) {
      // Every photo, a page at a time: one select stops at 1000 rows, which left a wedding's later
      // folders ("6- Pradhanam", "7- Wedding") showing 0 photos once the earlier ones held 1000.
      const { selectAllPages } = await import("./storage/select-all");
      const assetRows = await selectAllPages<ClientPhotoMeta & { derivatives?: unknown }>(
        (from, to, withCount) =>
          supabaseAdmin
            .from("storage_assets")
            .select(
              "id,album_id,starred,original_name,mime,width,height,created_at,derivatives",
              withCount ? { count: "exact" } : undefined,
            )
            .in("album_id", albumIds)
            .order("created_at", { ascending: true })
            .order("id", { ascending: true })
            .range(from, to),
      );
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
    const studio = await resolveOrgBranding(supabaseAdmin, proj.organization_id);

    return {
      project: proj,
      albums,
      assets,
      studio,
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
      cover: cover ? { ratio: cover.ratio } : null,
    };
  });

/**
 * Sign a page of gallery photos for the client portal. Each photo gets a small THUMB (grid), a
 * screen-sized PREVIEW (lightbox) and the full ORIGINAL `url` (download only). Signing only the
 * photos actually scrolled into view is what keeps a thousand-photo wedding loading instantly —
 * the whole album is never signed at once. Shared by nothing else; kept beside the page fn below.
 */
async function signClientPhotos(rows: SignableAsset[]) {
  const { resolveVariantPath, canCdnResize } = await import("../storage/provider");
  const { getStorageProvider } = await import("../storage/storage.service");
  const provider = await getStorageProvider();

  return Promise.all(
    rows.map(async (a) => {
      let url: string | null = null;
      let thumbUrl: string | null = null;
      let previewUrl: string | null = null;
      let hasThumb = false;
      try {
        url = (await provider.signGet(a.path, 900)).url;
      } catch {
        /* ignore — tile renders its placeholder */
      }
      // Whether the original may be pulled on the fly via a CDN downscale when no derivative exists
      // yet. Gated on FORMAT only (not byte size) to match the studio grid: a `width=`-resized URL
      // only ever hands the browser the small image, so a 20–40 MB wedding JPEG resizes fine. Camera
      // RAW/TIFF/HEIC aren't CDN-resizable, so they stay a "Processing…" placeholder — never the raw
      // original in an <img>. A 12 MB cap here is what made large JPEGs blank in the client portal
      // while the studio showed them.
      const inlineable = canCdnResize(a.mime);
      try {
        const thumbPath = resolveVariantPath(a.path, a.derivatives, "thumb");
        hasThumb = thumbPath !== a.path;
        if (hasThumb) {
          thumbUrl = (await provider.signGet(thumbPath, 900)).url;
        } else if (inlineable) {
          thumbUrl = (await provider.signGet(a.path, 900, { width: 400 })).url;
        }
      } catch {
        thumbUrl = null;
      }
      try {
        // Prefer the PRE-GENERATED 1800px webp derivative (served directly: no cold CDN transform,
        // no transformation cost). Fall back to a CDN-downscaled original only when safe to inline.
        const webpPath = resolveVariantPath(a.path, a.derivatives, "webp");
        const hasWebp = webpPath !== a.path;
        if (hasWebp) {
          previewUrl = (await provider.signGet(webpPath, 900)).url;
        } else if (inlineable) {
          previewUrl = (await provider.signGet(a.path, 900, { width: 1600 })).url;
        }
      } catch {
        previewUrl = null;
      }
      return { id: a.id, url, thumbUrl, previewUrl, hasThumb };
    }),
  );
}

/**
 * One page of signed photo URLs for an album in the client portal. The grid calls this as the
 * viewer scrolls (offset/limit), so only the photos on screen are ever signed — the whole album is
 * never loaded up front. Re-proves the PIN (anonymous endpoint) and confirms the album belongs to
 * the project before signing anything.
 */
export const getClientAlbumPhotos = createServerFn({ method: "POST" })
  .validator(
    (i: { projectId: string; pin?: string; albumId: string; offset?: number; limit?: number }) =>
      z
        .object({
          projectId: z.string().uuid(),
          pin: z.string().optional(),
          albumId: z.string().uuid(),
          offset: z.number().int().min(0).default(0),
          limit: z.number().int().min(1).max(60).default(24),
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
    const ids = await assetIdsInFileOrder(supabaseAdmin, (q) => q.eq("album_id", data.albumId));
    const pageIds = ids.slice(data.offset, data.offset + data.limit);
    const { data: rows } = pageIds.length
      ? await supabaseAdmin
          .from("storage_assets")
          .select("id,path,mime,bytes,derivatives")
          .in("id", pageIds)
      : { data: [] };

    const photos = await signClientPhotos(inIdOrder(pageIds, (rows ?? []) as SignableAsset[]));
    return { photos, total: ids.length, offset: data.offset };
  });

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
    // Previously it accepted any assetId and wrote to it with the service-role client.
    await assertClientPin(supabaseAdmin, data.projectId, data.pin);

    const { data: albums } = await supabaseAdmin
      .from("gallery_albums")
      .select("id")
      .eq("project_id", data.projectId);

    const albumIds = (albums ?? []).map((a: { id: string }) => a.id);
    if (albumIds.length === 0) throw new Error("Asset does not belong to this project");

    const { data: rows, error } = await supabaseAdmin
      .from("storage_assets")
      .update({ starred: data.starred })
      .eq("id", data.assetId)
      .in("album_id", albumIds)
      .select("id");

    if (error) throw new Error(error.message);
    if (!rows || rows.length === 0) throw new Error("Asset does not belong to this project");
    return { ok: true };
  });
