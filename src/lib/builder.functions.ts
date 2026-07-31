import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";
import { generateText, Output } from "ai";
import { createAiProvider } from "@/lib/ai-gateway.server";

/**
 * Phase 4 — Website Builder server functions
 * Persistence: sites + append-only versions (autosave, undo/redo)
 * AI copy: AI Gateway with structured output
 */

export const listBuilderData = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;
    const [sites, templates] = await Promise.all([
      supabase
        .from("builder_sites")
        .select("*")
        .eq("owner_id", userId)
        .order("updated_at", { ascending: false }),
      supabase.from("builder_templates").select("*").eq("active", true),
    ]);
    return { sites: sites.data ?? [], templates: templates.data ?? [] };
  });

export const createSite = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        slug: z
          .string()
          .min(2)
          .max(60)
          .regex(/^[a-z0-9-]+$/),
        title: z.string().min(1).max(120),
        templateCode: z.string().optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { data: tpl } = data.templateCode
      ? await supabase
          .from("builder_templates")
          .select("sections")
          .eq("code", data.templateCode)
          .maybeSingle()
      : { data: null };
    const { data: site, error } = await supabase
      .from("builder_sites")
      .insert({
        owner_id: userId,
        slug: data.slug,
        title: data.title,
        template_code: data.templateCode ?? null,
        content: { sections: tpl?.sections ?? [] },
      })
      .select("*")
      .single();
    if (error) throw new Response(error.message, { status: 400 });
    return site;
  });

export const saveSite = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        siteId: z.string().uuid(),
        content: z.record(z.string(), z.any()),
        title: z.string().optional(),
        seoTitle: z.string().optional(),
        seoDescription: z.string().optional(),
        label: z.string().optional(),
        snapshot: z.boolean().default(true),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { data: site, error } = await supabase
      .from("builder_sites")
      .update({
        content: data.content as never,
        updated_at: new Date().toISOString(),
        ...(data.title !== undefined ? { title: data.title } : {}),
        ...(data.seoTitle !== undefined ? { seo_title: data.seoTitle } : {}),
        ...(data.seoDescription !== undefined ? { seo_description: data.seoDescription } : {}),
      })
      .eq("id", data.siteId)
      .eq("owner_id", userId)
      .select("*")
      .single();
    if (error) throw new Response(error.message, { status: 400 });

    if (data.snapshot) {
      await supabase.from("builder_versions").insert({
        site_id: data.siteId,
        owner_id: userId,
        label: data.label ?? "autosave",
        content: data.content,
      });
      // Keep the last 30 versions per site
      const { data: old } = await supabase
        .from("builder_versions")
        .select("id")
        .eq("site_id", data.siteId)
        .order("created_at", { ascending: false })
        .range(30, 999);
      if (old && old.length) {
        await supabase
          .from("builder_versions")
          .delete()
          .in(
            "id",
            old.map((v) => v.id),
          );
      }
    }

    return site;
  });

export const listVersions = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ siteId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: rows } = await context.supabase
      .from("builder_versions")
      .select("id,label,created_at")
      .eq("site_id", data.siteId)
      .order("created_at", { ascending: false })
      .limit(30);
    return rows ?? [];
  });

export const restoreVersion = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ versionId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { data: v, error } = await supabase
      .from("builder_versions")
      .select("site_id,content")
      .eq("id", data.versionId)
      .maybeSingle();
    if (error || !v) throw new Response("Not found", { status: 404 });
    const { data: site, error: err2 } = await supabase
      .from("builder_sites")
      .update({ content: v.content, updated_at: new Date().toISOString() })
      .eq("id", v.site_id)
      .eq("owner_id", userId)
      .select("*")
      .single();
    if (err2) throw new Response(err2.message, { status: 400 });
    return site;
  });

export const publishSite = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ siteId: z.string().uuid(), published: z.boolean() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { data: site, error } = await supabase
      .from("builder_sites")
      .update({
        published: data.published,
        published_at: data.published ? new Date().toISOString() : null,
      })
      .eq("id", data.siteId)
      .eq("owner_id", userId)
      .select("*")
      .single();
    if (error) throw new Response(error.message, { status: 400 });
    return site;
  });

// ---------- AI copy ----------

const AiCopySchema = z.object({
  headline: z.string(),
  subheadline: z.string(),
  cta: z.string(),
  story: z.string(),
  seo_title: z.string(),
  seo_description: z.string(),
});

export const generateAiCopy = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        siteId: z.string().uuid().optional(),
        prompt: z.string().min(4).max(1000),
        tone: z.enum(["romantic", "modern", "minimal", "playful", "traditional"]).default("modern"),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { enforce, logSecurityEvent } = await import("./rate-limit.server");
    for (const bucket of ["ai", "ai_daily"] as const) {
      const hit = await enforce(bucket, `user:${context.userId}`);
      if (!hit.allowed) {
        await logSecurityEvent({
          eventType: "rate_limit_exceeded",
          severity: "warn",
          userId: context.userId,
          bucket,
          route: "builder/generateAiCopy",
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
      const { output } = await generateText({
        model: gateway("google/gemini-3-flash-preview"),
        output: Output.object({ schema: AiCopySchema }),
        system:
          "You write premium wedding-invitation website copy for Indian couples. Keep it warm, elegant, and specific. Avoid clichés. Return JSON matching the schema.",
        prompt: `Tone: ${data.tone}\nBrief from couple: ${data.prompt}\n\nReturn: hero headline (2–5 words), subheadline (one sentence), CTA button label, story paragraph (60–90 words), SEO title (<60 chars), SEO description (<155 chars).`,
      });

      if (data.siteId) {
        await context.supabase.from("builder_ai_generations").insert({
          site_id: data.siteId,
          owner_id: context.userId,
          kind: "hero_copy",
          prompt: data.prompt,
          output,
        });
      }
      return output;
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
