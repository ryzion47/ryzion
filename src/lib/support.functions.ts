import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuthAllowExpired } from "@/integrations/supabase/auth-middleware";
import { MAX_ATTACHMENTS, MAX_ATTACHMENT_BYTES, validateAttachment } from "./support-attachments";

/**
 * In-app support ticket capture → Zoho Desk, with optional screenshot/file attachments.
 *
 * Auth-gated but reachable AFTER a trial expires (requireSupabaseAuthAllowExpired): a locked-out
 * customer is exactly who needs to reach support. Rate-limited per user. The requester's
 * email/name/plan are resolved server-side (never trusted from the client) and attached so an agent
 * has context. Files arrive as multipart FormData, are re-validated here (type/size/count), and are
 * uploaded to the ticket best-effort — a failed attachment never loses the ticket. Desk failures
 * degrade to a clear "email us" fallback rather than erroring.
 */

type ParsedInput = { subject: string; message: string; files: File[] };

function parseInput(raw: unknown): ParsedInput {
  if (!(raw instanceof FormData)) {
    // Allow a plain object too (no attachments), so the fn works either way.
    const obj = z.object({ subject: z.string(), message: z.string() }).parse(raw);
    return {
      subject: textField(obj.subject, "subject"),
      message: textField(obj.message, "message", 10, 5000),
      files: [],
    };
  }
  const subject = textField(String(raw.get("subject") ?? ""), "subject");
  const message = textField(String(raw.get("message") ?? ""), "message", 10, 5000);
  const files = raw.getAll("files").filter((f): f is File => f instanceof File && f.size > 0);
  if (files.length > MAX_ATTACHMENTS) {
    throw new Error(`Too many files (max ${MAX_ATTACHMENTS}).`);
  }
  for (const f of files) {
    const err = validateAttachment({ type: f.type, size: f.size, name: f.name });
    if (err) throw new Error(err);
    if (f.size > MAX_ATTACHMENT_BYTES) throw new Error(`${f.name}: too large.`);
  }
  return { subject, message, files };
}

function textField(v: string, label: string, min = 3, max = 200): string {
  const t = v.trim();
  if (t.length < min) throw new Error(`${label} is too short.`);
  if (t.length > max) throw new Error(`${label} is too long.`);
  return t;
}

export const createSupportTicket = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuthAllowExpired])
  .validator(parseInput)
  .handler(
    async ({
      data,
      context,
    }): Promise<{
      ok: boolean;
      ticketNumber?: string;
      attachmentsUploaded?: number;
      attachmentsFailed?: number;
      message?: string;
    }> => {
      const { userId } = context;

      const { enforce, logSecurityEvent } = await import("./rate-limit.server");
      const hit = await enforce("public_form", `support:user:${userId}`);
      if (!hit.allowed) {
        await logSecurityEvent({
          eventType: "rate_limit_exceeded",
          severity: "warn",
          bucket: "public_form",
          route: "form/support",
          detail: { retry_after: hit.retryAfter, userId },
        });
        return { ok: false, message: `Too many attempts. Try again in ${hit.retryAfter}s.` };
      }

      try {
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const admin = supabaseAdmin as any;

        // Resolve requester identity server-side — never trust the client for who is filing this.
        const { data: authUser } = await admin.auth.admin.getUserById(userId);
        const email = authUser?.user?.email as string | undefined;
        if (!email) {
          console.error("[support] no email for user", userId);
          return { ok: false, message: "We couldn't verify your account email." };
        }

        const { data: profile } = await admin
          .from("profiles")
          .select("full_name, studio")
          .eq("id", userId)
          .maybeSingle();
        const name = (profile?.full_name || profile?.studio || undefined) as string | undefined;

        // Plan is best-effort context only; a lookup failure must not block the ticket.
        let plan = "unknown";
        try {
          const { getSubscriptionState } = await import("./subscription.server");
          plan = (await getSubscriptionState(userId)).plan;
        } catch {
          /* leave plan as "unknown" */
        }

        const { createTicket, addAttachment } = await import("./zoho-desk.server");
        const result = await createTicket({
          subject: data.subject,
          description: data.message,
          email,
          name,
          context: { Plan: plan, UserId: userId },
        });

        if (!result.ok) {
          // Desk unconfigured or failing — tell the user to fall back to email rather than pretend.
          return {
            ok: false,
            message: "We couldn't open a ticket just now. Please email hello@ryzionos.com.",
          };
        }

        // Upload attachments best-effort. The ticket already exists; a failed file must not fail
        // the whole request — we just report how many made it so the UI can nudge if needed.
        let uploaded = 0;
        let failed = 0;
        if (result.ticketId && data.files.length) {
          for (const f of data.files) {
            try {
              const bytes = new Uint8Array(await f.arrayBuffer());
              const r = await addAttachment(result.ticketId, {
                name: f.name,
                type: f.type,
                bytes,
              });
              if (r.ok) uploaded++;
              else failed++;
            } catch (e) {
              console.error("[support] attachment read/upload failed:", e);
              failed++;
            }
          }
        }

        return {
          ok: true,
          ticketNumber: result.ticketNumber,
          attachmentsUploaded: uploaded,
          attachmentsFailed: failed,
        };
      } catch (err) {
        console.error("[support] ticket capture failed:", err);
        return { ok: false, message: "Something went wrong. Please email hello@ryzionos.com." };
      }
    },
  );
