import { createServerFn } from "@tanstack/react-start";
import { generateText } from "ai";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { createAiProvider } from "./ai-gateway.server";

const MessageSchema = z.object({
  role: z.enum(["user", "assistant", "system"]),
  content: z.string().min(1).max(8000),
});

const SYSTEM = `You are Ryzion Copilot, an assistant embedded in a SaaS operating system for the wedding industry.
The user is a studio owner, planner, photographer or coordinator.
Be concise (under 120 words unless asked), warm, specific. Use INR for money, DD MMM YYYY for dates.
When the user asks for drafts (WhatsApp replies, contracts, timelines, quotes), return production-ready text — no placeholders like [Name].
If the user asks something outside the wedding studio operations context, help briefly and steer back.`;

export const chatWithCopilot = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d) =>
    z
      .object({
        messages: z.array(MessageSchema).min(1).max(40),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { assertModuleAccess } = await import("./module-access.server");
    await assertModuleAccess(context.userId, "ai");

    const { enforce, logSecurityEvent } = await import("./rate-limit.server");
    for (const bucket of ["ai", "ai_daily"] as const) {
      const hit = await enforce(bucket, `user:${context.userId}`);
      if (!hit.allowed) {
        await logSecurityEvent({
          eventType: "rate_limit_exceeded",
          severity: "warn",
          userId: context.userId,
          bucket,
          route: "ai/copilot",
          detail: { retry_after: hit.retryAfter },
        });
        throw new Response(`AI rate limit reached. Try again in ${hit.retryAfter}s.`, {
          status: 429,
          headers: { "Retry-After": String(hit.retryAfter) },
        });
      }
    }
    const key = process.env.OPENROUTER_API_KEY;
    if (!key) throw new Response("AI is not configured", { status: 500 });
    const gateway = createAiProvider(key);

    try {
      const { text } = await generateText({
        model: gateway("google/gemini-3-flash-preview"),
        system: SYSTEM,
        messages: data.messages.filter((m) => m.role !== "system"),
      });
      return { text };
    } catch (e: any) {
      const msg = String(e?.message ?? e);
      if (msg.includes("429"))
        throw new Response("Rate limited — try again in a moment.", { status: 429 });
      if (msg.includes("402"))
        throw new Response("AI credits exhausted. Add credits in Settings → Plans & credits.", {
          status: 402,
        });
      throw new Response(`AI failed: ${msg}`, { status: 500 });
    }
  });
