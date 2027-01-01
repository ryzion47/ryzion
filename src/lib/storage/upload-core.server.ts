/**
 * Upload rules shared by every way a file can enter storage.
 *
 * Server-only. There are two entry points today — the signed-in browser upload
 * (requestUploadUrl / finalizeUpload in storage.functions.ts) and the headless camera ingest
 * (storage/ingest.server.ts, used by /api/public/ingest/*). Both must enforce the same quota,
 * reject the same file types and kick the same pipelines; if each kept its own copy, the
 * camera path would quietly fall behind the next time a rule changed.
 *
 * Failures are thrown as `Response` objects, which is what the browser path has always done.
 * The public ingest routes return a thrown Response to the caller as-is.
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyClient = any;

/**
 * Reject an upload that would push the organization past its storage plan.
 *
 * `userId` is whose plan applies (the uploader, or the studio user who created an ingest
 * token); `organizationId` is whose usage is counted.
 */
export async function assertUploadQuota(
  client: AnyClient,
  userId: string,
  organizationId: string,
  requestedBytes: number,
): Promise<void> {
  const { resolveUserPermissions } = await import("../permissions");
  const permissions = await resolveUserPermissions(userId);
  const maxBytes = permissions.maxStorageMb * 1024 * 1024;

  if (permissions.maxStorageMb === 0) {
    throw new Response(
      "NO_STORAGE_PLAN: No storage plan is currently active for your studio. Please add or upgrade a storage plan to upload media.",
      { status: 402 },
    );
  }

  const { data: usageRow } = await client
    .from("storage_usage_by_org")
    .select("bytes_total")
    .eq("organization_id", organizationId)
    .maybeSingle();

  const currentBytes = Number(usageRow?.bytes_total ?? 0);

  if (currentBytes + requestedBytes > maxBytes) {
    const usedMb = (currentBytes / (1024 * 1024)).toFixed(1);
    const limitMb = permissions.maxStorageMb;
    const neededMb = Math.ceil((currentBytes + requestedBytes - maxBytes) / (1024 * 1024));
    throw new Response(
      `QUOTA_EXCEEDED: Storage quota exceeded! Studio is using ${usedMb} MB of ${limitMb} MB limit. You need at least ${neededMb} MB more storage. Please upgrade your storage plan.`,
      { status: 402 },
    );
  }
}

const FORBIDDEN_MIMES = [
  "application/x-executable",
  "application/x-msdownload",
  "application/x-sh",
  "application/x-php",
  "text/x-php",
];

/**
 * Reject executables by the MIME the storage backend reports and by extension (Task H-4).
 * Run after the bytes are uploaded, on the backend's view of them — never trust the client's.
 */
export function assertNotExecutable(detectedContentType: string | null | undefined, path: string) {
  const mime = (detectedContentType ?? "").toLowerCase();
  if (
    FORBIDDEN_MIMES.includes(mime) ||
    path.endsWith(".exe") ||
    path.endsWith(".php") ||
    path.endsWith(".sh") ||
    path.endsWith(".bat")
  ) {
    throw new Response("Invalid file type: Executable files are strictly forbidden.", {
      status: 400,
    });
  }
}

/** Whether this organization's plan includes AI face scan (Growth / Enterprise). */
export async function orgHasFaceScan(organizationId: string): Promise<boolean> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data: org } = await (supabaseAdmin as AnyClient)
    .from("organizations")
    .select("plan")
    .eq("id", organizationId)
    .maybeSingle();
  const { getPermissionsForPlan } = await import("../permissions");
  return getPermissionsForPlan(String(org?.plan ?? "starter")).canUseAIFaceScan;
}

/**
 * Queue the work an uploaded image needs: derivatives (thumb/webp) always, and face indexing
 * when it sits in an album on a plan with AI face scan.
 *
 * `client` is whoever owns the call: the user's client on the browser path (the enqueue RPCs
 * check the asset belongs to auth.uid()), or service_role on the ingest path (no auth.uid(), so
 * that check is skipped — the token has already proven which album the upload belongs to).
 *
 * Face-index failures are swallowed: an upload must never fail because indexing could not be
 * queued. The manual "AI Face Scan" backfill and the cron are the safety net.
 */
export async function queueUploadPipelines(
  client: AnyClient,
  asset: { id: string; album_id: string | null; organization_id: string | null },
  detectedContentType: string | null | undefined,
): Promise<void> {
  if (!(detectedContentType ?? "").startsWith("image/")) return;

  // Logged rather than ignored: a photo with no jobs keeps its thumbnail "pending" until the
  // backfill.
  const { error: jobsErr } = await client.rpc("enqueue_derivative_jobs", { _asset: asset.id });
  if (jobsErr) console.warn("[upload] derivative jobs not queued:", jobsErr.message);

  if (!asset.album_id || !asset.organization_id) return;
  try {
    if (await orgHasFaceScan(asset.organization_id)) {
      await client.rpc("enqueue_face_index_job", { _asset: asset.id });
    }
  } catch (e) {
    console.warn("[upload] face-index enqueue skipped:", e);
  }
}
