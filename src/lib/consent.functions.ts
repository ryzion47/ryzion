import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import {
  CONSENT_PURPOSES,
  NOTICE_VERSION,
  PURPOSES_BY_POINT,
  isPurposeAllowedAt,
  type CollectionPoint,
  type ConsentPurpose,
} from "@/lib/consent";

/**
 * Writing and answering the DPDP consent ledger.
 *
 * These are deliberately UNAUTHENTICATED. The people whose consent matters most here
 * — wedding guests, RSVP responders, gallery visitors — never hold an account, and
 * putting the receipt behind a login would mean the only consents we can prove are
 * the ones we needed least.
 *
 * Everything therefore runs through the service role with a hard allow-list: a caller
 * may only assert purposes that belong to the collection point they name, and the row
 * they write carries no field they control that is trusted anywhere else.
 */

const PURPOSE_IDS = Object.keys(CONSENT_PURPOSES) as [ConsentPurpose, ...ConsentPurpose[]];
const COLLECTION_POINTS = Object.keys(PURPOSES_BY_POINT) as [CollectionPoint, ...CollectionPoint[]];

/**
 * Salted, truncated hash of the caller's IP.
 *
 * A consent receipt should be able to answer "was this the same person who filed the
 * request" without the ledger itself becoming a log of who was at which wedding. The
 * salt is the media-token secret because it is already a required, rotated,
 * server-only secret — an unsalted hash of an IPv4 address is trivially reversible by
 * enumeration, which would make this field personal data rather than a safeguard.
 */
async function hashIp(ip: string): Promise<string | null> {
  if (!ip || ip === "unknown") return null;
  const salt = process.env.MEDIA_TOKEN_SECRET ?? process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
  if (!salt) return null;
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${salt}:${ip}`));
  return [...new Uint8Array(digest)]
    .slice(0, 16)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/**
 * The service-role client, untyped.
 *
 * `consent_records` and `data_rights_requests` are new in
 * 20260817000000_dpdp_consent_and_rights.sql and are not yet in the generated
 * `Database` types, so the typed client rejects the table name outright. Casting at
 * this one seam keeps the cast out of every call site; drop it once the types are
 * regenerated against the migrated schema (DPDP_PROGRESS.md, open item OI-1).
 */
async function adminClient(): Promise<any> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin as any;
}

async function requestContext() {
  const { getRequest } = await import("@tanstack/react-start/server");
  const { clientIpFromRequest } = await import("@/lib/rate-limit.server");
  const req = getRequest();
  return {
    ipHash: await hashIp(clientIpFromRequest(req)),
    // Truncated: enough to distinguish a browser from a script, short of a fingerprint.
    userAgent: (req.headers.get("user-agent") ?? "").slice(0, 256) || null,
  };
}

const decisionSchema = z.object({
  purpose: z.enum(PURPOSE_IDS),
  granted: z.boolean(),
});

/**
 * Record one or more per-purpose decisions.
 *
 * Takes an array rather than a single purpose because a form is answered as a set:
 * writing them in one call means a refusal of the optional purpose is stored with the
 * same timestamp as the acceptance of the required one, which is what makes the
 * receipt legible later.
 *
 * Refusals are recorded, not just grants. "They never consented" and "we never asked"
 * look identical in a grant-only ledger, and only one of those is defensible.
 */
export const recordConsent = createServerFn({ method: "POST" })
  .validator((d: unknown) =>
    z
      .object({
        collectionPoint: z.enum(COLLECTION_POINTS),
        decisions: z.array(decisionSchema).min(1).max(10),
        subjectKind: z.enum(["user", "guest", "client", "lead", "visitor"]),
        subjectEmail: z.string().email().optional(),
        subjectPhone: z.string().max(32).optional(),
        subjectRef: z.string().max(128).optional(),
        organizationId: z.string().uuid().optional(),
        userId: z.string().uuid().optional(),
      })
      .parse(d),
  )
  .handler(async ({ data }) => {
    // Public, unauthenticated endpoint — throttle per IP so the consent ledger cannot be
    // flooded. A blocked call records nothing, same shape as the write-failure path below.
    {
      const { getRequest } = await import("@tanstack/react-start/server");
      const { clientIpFromRequest, enforce } = await import("@/lib/rate-limit.server");
      const gate = await enforce("public_form", `consent:ip:${clientIpFromRequest(getRequest())}`);
      if (!gate.allowed) return { ok: false as const, recorded: 0 };
    }

    // A caller must not be able to manufacture a receipt for a purpose the surface
    // never displayed — that would be a consent record with no notice behind it.
    const offending = data.decisions.find(
      (d) => !isPurposeAllowedAt(data.collectionPoint, d.purpose),
    );
    if (offending) {
      throw new Error(
        `Purpose "${offending.purpose}" is not collected at "${data.collectionPoint}".`,
      );
    }

    const admin = await adminClient();
    const { ipHash, userAgent } = await requestContext();

    const rows = data.decisions.map((d) => ({
      user_id: data.userId ?? null,
      subject_kind: data.subjectKind,
      subject_email: data.subjectEmail ?? null,
      subject_phone: data.subjectPhone ?? null,
      subject_ref: data.subjectRef ?? null,
      organization_id: data.organizationId ?? null,
      purpose: d.purpose,
      granted: d.granted,
      notice_version: NOTICE_VERSION,
      collection_point: data.collectionPoint,
      ip_hash: ipHash,
      user_agent: userAgent,
    }));

    const { error } = await admin.from("consent_records").insert(rows);

    if (error) {
      // Never block the user's actual task on a ledger write. A guest who cannot RSVP
      // because our audit table is down is a worse outcome than a missing receipt —
      // and the error is loud enough here to be caught in monitoring.
      console.error("[consent] receipt write failed:", error.message);
      return { ok: false as const, recorded: 0 };
    }

    return { ok: true as const, recorded: rows.length };
  });

/**
 * File a data-principal request (s.11 access, s.12 correction/erasure, s.13 grievance,
 * s.6(4) withdrawal, s.14 nomination).
 *
 * Rate limited on the public_form bucket: the form is unauthenticated and emails a
 * human, so it is exactly the shape of thing that gets used to send us 10,000 of them.
 */
export const submitDataRightsRequest = createServerFn({ method: "POST" })
  .validator((d: unknown) =>
    z
      .object({
        requestType: z.enum([
          "access",
          "correction",
          "erasure",
          "withdraw_consent",
          "nominate",
          "grievance",
        ]),
        fullName: z.string().trim().min(1).max(200),
        email: z.string().email(),
        phone: z.string().trim().max(32).optional(),
        relatesTo: z.string().trim().max(500).optional(),
        details: z.string().trim().max(5000).optional(),
      })
      .parse(d),
  )
  .handler(async ({ data }) => {
    const { getRequest } = await import("@tanstack/react-start/server");
    const { clientIpFromRequest, enforce, logSecurityEvent } =
      await import("@/lib/rate-limit.server");
    const req = getRequest();
    const ip = clientIpFromRequest(req);

    const hit = await enforce("public_form", `data_rights:ip:${ip}`);
    if (!hit.allowed) {
      await logSecurityEvent({
        eventType: "rate_limited",
        severity: "warn",
        ip,
        bucket: "public_form",
        route: "data_rights_request",
      });
      return {
        ok: false as const,
        error: "rate_limited" as const,
        message: `Too many requests. Please try again in ${hit.retryAfter} seconds.`,
      };
    }

    const admin = await adminClient();
    const { data: row, error } = await admin
      .from("data_rights_requests")
      .insert({
        request_type: data.requestType,
        full_name: data.fullName,
        email: data.email.toLowerCase(),
        phone: data.phone ?? null,
        relates_to: data.relatesTo ?? null,
        details: data.details ?? null,
      })
      .select("id, created_at, due_at")
      .single();

    if (error) {
      console.error("[data-rights] insert failed:", error.message);
      throw new Error("We could not file your request. Please email us instead.");
    }

    // TODO(dpdp): notify the Grievance Officer inbox. Until this is wired, the queue
    // is only visible in the database — see DPDP_PROGRESS.md, open item OI-3.
    return {
      ok: true as const,
      referenceId: row.id as string,
      dueAt: row.due_at as string,
    };
  });
