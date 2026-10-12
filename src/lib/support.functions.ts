import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuthAllowExpired } from "@/integrations/supabase/auth-middleware";

/**
 * In-app support ticket capture → Zoho Desk.
 *
 * Auth-gated but reachable AFTER a trial expires (requireSupabaseAuthAllowExpired): a locked-out
 * customer is exactly who needs to reach support. Rate-limited per user to stop a jammed form or
 * abuse flooding the Desk queue. The requester's email/name/plan are resolved server-side (never
 * trusted from the client) and attached so an agent has context. Desk failures degrade to a clear
 * "email us" fallback rather than erroring.
 */
export const createSupportTicket = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuthAllowExpired])
  .validator((raw: unknown) =>
    z
      .object({
        subject: z.string().trim().min(3).max(200),
        message: z.string().trim().min(10).max(5000),
      })
      .parse(raw),
  )
  .handler(
    async ({
      data,
      context,
    }): Promise<{ ok: boolean; ticketNumber?: string; message?: string }> => {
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

        const { createTicket } = await import("./zoho-desk.server");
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
        return { ok: true, ticketNumber: result.ticketNumber };
      } catch (err) {
        console.error("[support] ticket capture failed:", err);
        return { ok: false, message: "Something went wrong. Please email hello@ryzionos.com." };
      }
    },
  );
