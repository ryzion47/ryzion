import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

/**
 * Public waitlist capture for the pre-launch coming-soon page.
 *
 * No auth (anonymous visitors submit it), so it is rate-limited per IP and writes with the service
 * role — the waitlist_signups table has RLS on with no policies, so this function is the only way
 * in. Email is unique and case-folded, so a repeat submit is idempotent. The response never
 * reveals whether the address was already on the list (no enumeration), and any storage error is
 * swallowed into a generic failure rather than leaking DB detail to the page.
 */
export const joinWaitlist = createServerFn({ method: "POST" })
  .validator((raw: unknown) =>
    z
      .object({
        email: z.string().email().max(254),
        source: z.string().max(64).optional(),
      })
      .parse(raw),
  )
  .handler(async ({ data }): Promise<{ ok: boolean; message?: string }> => {
    const { enforce, clientIpFromRequest, normalizeEmail, logSecurityEvent } =
      await import("./rate-limit.server");
    const { getRequest } = await import("@tanstack/react-start/server");

    const ip = clientIpFromRequest(getRequest());
    const hit = await enforce("public_form", `waitlist:ip:${ip}`);
    if (!hit.allowed) {
      await logSecurityEvent({
        eventType: "rate_limit_exceeded",
        severity: "warn",
        ip,
        bucket: "public_form",
        route: "form/waitlist",
        detail: { retry_after: hit.retryAfter },
      });
      return { ok: false, message: `Too many attempts. Try again in ${hit.retryAfter}s.` };
    }

    const email = normalizeEmail(data.email);
    if (!email) return { ok: false, message: "Enter a valid email." };

    try {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const admin = supabaseAdmin as any;
      // Insert (not upsert) so we can tell a first-time signup from a repeat: a repeat hits the
      // unique index (23505) and is treated as an idempotent success WITHOUT re-sending mail.
      const { error } = await admin
        .from("waitlist_signups")
        .insert({ email, source: data.source ?? "coming_soon" });
      if (error) {
        if ((error as { code?: string }).code === "23505") return { ok: true };
        throw new Error(error.message);
      }
      // New signup → confirmation email, best-effort. Never fail the signup on email trouble: the
      // address is already stored, and email is gated on ZEPTOMAIL_API_KEY (or the RESEND_API_KEY fallback) being configured.
      try {
        const { sendWaitlistConfirmation } = await import("./email.server");
        await sendWaitlistConfirmation(email);
      } catch (mailErr) {
        console.error("[waitlist] confirmation email failed:", mailErr);
      }
      return { ok: true };
    } catch (err) {
      console.error("[waitlist] capture failed:", err);
      return { ok: false, message: "Something went wrong. Please try again." };
    }
  });
