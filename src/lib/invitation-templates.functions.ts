/**
 * Invitation templates made without code: created from a real website or imported from an
 * exported file, managed in the Control Center (Templates tab), shown in the marketplace once
 * published. File format and design checks: template-format.ts. Process: docs/invitation-templates.md.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { assertSuperAdmin } from "./platform-admin.functions";
import {
  customTemplateId,
  parseTemplateFile,
  rowToTemplateDef,
  templateContentSchema,
  validateTemplateContent,
  type InvitationTemplateRow,
} from "./template-format";

const MISSING_TABLE =
  "Templates aren't set up on this environment yet — run migration 20261019150000_invitation_templates.sql.";

function tableError(error: { code?: string; message?: string }): Error {
  if (error.code === "42P01" || /invitation_templates/.test(error.message ?? "")) {
    return new Error(MISSING_TABLE);
  }
  return new Error(error.message || "Couldn't save the template.");
}

async function admin() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin as any;
}

async function takenIds(db: any): Promise<Set<string>> {
  const { data } = await db.from("invitation_templates").select("id");
  return new Set((data ?? []).map((r: { id: string }) => r.id));
}

/** Published custom templates, for the marketplace and builder (merged with the built-ins client-side). */
export const listCustomTemplates = createServerFn({ method: "GET" }).handler(async () => {
  const { fetchCustomTemplateRows } = await import("./invitation-templates.server");
  const rows = await fetchCustomTemplateRows(await admin());
  // Section data is free-form JSON; the serializer's types can't see that, hence the cast.
  return rows.map(rowToTemplateDef) as any[];
});

/* ---------- Control Center ---------- */

export const adminListInvitationTemplates = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertSuperAdmin(context);
    const db = await admin();
    const { data, error } = await db
      .from("invitation_templates")
      .select("*")
      .order("created_at", { ascending: false });
    if (error) return { ready: false, templates: [] as any[] };

    // How many sites use each template, so deleting one in use can be refused up front.
    const ids = (data ?? []).map((r: InvitationTemplateRow) => r.id);
    const inUse: Record<string, number> = {};
    if (ids.length) {
      const { data: accs } = await db
        .from("invitation_accounts")
        .select("template_id, secondary_template_id")
        .or(`template_id.in.(${ids.join(",")}),secondary_template_id.in.(${ids.join(",")})`);
      for (const a of accs ?? []) {
        for (const t of [a.template_id, a.secondary_template_id]) {
          if (t && ids.includes(t)) inUse[t] = (inUse[t] ?? 0) + 1;
        }
      }
    }
    return {
      ready: true,
      templates: (data ?? []).map((r: InvitationTemplateRow) => ({
        ...r,
        in_use: inUse[r.id] ?? 0,
      })) as any[],
    };
  });

const MetaInput = z.object({
  name: z.string().trim().min(2).max(60),
  eventType: z.string().trim().min(2).max(40),
  isPremium: z.boolean(),
  preview: templateContentSchema.shape.preview,
});

/** Turn a website someone designed in the builder into a draft template. */
export const adminCreateTemplateFromSite = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) =>
    MetaInput.extend({
      slug: z
        .string()
        .trim()
        .toLowerCase()
        .regex(/^[a-z0-9-]{1,60}$/, "Enter the website's URL name, e.g. asha-rohan"),
    }).parse(d),
  )
  .handler(async ({ data, context }) => {
    await assertSuperAdmin(context);
    const db = await admin();
    const { data: rows, error } = await db
      .from("invitation_accounts")
      .select("public_slug, slug, secondary_slug, builder_document, secondary_builder_document")
      .or(`public_slug.eq.${data.slug},slug.eq.${data.slug},secondary_slug.eq.${data.slug}`)
      .limit(1);
    if (error) throw new Error(error.message);
    const row = rows?.[0];
    if (!row) throw new Error(`No website found at /${data.slug}.`);
    const isSecond =
      row.secondary_slug === data.slug && row.public_slug !== data.slug && row.slug !== data.slug;
    const doc = isSecond ? row.secondary_builder_document : row.builder_document;
    if (!doc?.theme || !Array.isArray(doc.sections) || !doc.sections.length) {
      throw new Error("That website has no design saved yet — open it in the builder first.");
    }

    const parsed = templateContentSchema.safeParse({
      name: data.name,
      eventType: data.eventType,
      isPremium: data.isPremium,
      preview: data.preview,
      theme: doc.theme,
      sections: doc.sections,
    });
    if (!parsed.success) {
      throw new Error("That website's design couldn't be read as a template.");
    }
    const problems = validateTemplateContent(parsed.data);
    if (problems.length) throw new Error(problems.join("\n"));
    return insertTemplate(db, parsed.data, context.userId);
  });

/** Import an exported template file (as text). Lands as a draft. */
export const adminImportTemplate = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => z.object({ file: z.string().min(2).max(2_000_000) }).parse(d))
  .handler(async ({ data, context }) => {
    await assertSuperAdmin(context);
    const result = parseTemplateFile(data.file);
    if (!result.ok) throw new Error(result.problems.join("\n"));
    return insertTemplate(await admin(), result.template, context.userId);
  });

async function insertTemplate(db: any, t: z.infer<typeof templateContentSchema>, userId: string) {
  const { WEBSITE_TEMPLATES } = await import("./builder-types");
  const taken = await takenIds(db);
  for (const b of WEBSITE_TEMPLATES) taken.add(b.id);
  const id = customTemplateId(t.name, taken);
  const { error } = await db.from("invitation_templates").insert({
    id,
    name: t.name,
    event_type: t.eventType,
    is_premium: t.isPremium,
    status: "draft",
    preview: t.preview,
    theme: t.theme,
    sections: t.sections,
    created_by: userId,
  });
  if (error) throw tableError(error);
  return { id };
}

export const adminUpdateInvitationTemplate = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) =>
    MetaInput.partial()
      .extend({
        id: z.string().regex(/^custom-[a-z0-9-]+$/),
        status: z.enum(["draft", "published"]).optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    await assertSuperAdmin(context);
    const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (data.name !== undefined) patch.name = data.name;
    if (data.eventType !== undefined) patch.event_type = data.eventType;
    if (data.isPremium !== undefined) patch.is_premium = data.isPremium;
    if (data.preview !== undefined) patch.preview = data.preview;
    if (data.status !== undefined) patch.status = data.status;
    const { error } = await (
      await admin()
    )
      .from("invitation_templates")
      .update(patch)
      .eq("id", data.id);
    if (error) throw tableError(error);
    return { ok: true };
  });

export const adminDeleteInvitationTemplate = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => z.object({ id: z.string().regex(/^custom-[a-z0-9-]+$/) }).parse(d))
  .handler(async ({ data, context }) => {
    await assertSuperAdmin(context);
    const db = await admin();
    // A site on this template keeps its own copy of the design, but its Premium status is read
    // from the template — deleting it would let a Premium design be published at Standard price.
    const { count } = await db
      .from("invitation_accounts")
      .select("id", { count: "exact", head: true })
      .or(`template_id.eq.${data.id},secondary_template_id.eq.${data.id}`);
    if (count) {
      throw new Error(
        `${count} website${count === 1 ? " uses" : "s use"} this template. Unpublish it instead — it disappears from the marketplace and existing sites keep working.`,
      );
    }
    const { error } = await db.from("invitation_templates").delete().eq("id", data.id);
    if (error) throw tableError(error);
    return { ok: true };
  });
