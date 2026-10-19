/**
 * Server-only: the full template catalogue — built-in templates from builder-types.ts plus the
 * ones made in the Control Center (`invitation_templates`).
 *
 * Premium checks must see every custom template, published or not: a customer who picked a
 * Premium template before it was unpublished is still on a Premium design. So callers doing
 * checks pass `includeDrafts: true`; only the marketplace listing filters to published ones.
 */
import { WEBSITE_TEMPLATES, type WebsiteTemplateDef } from "./builder-types";
import { rowToTemplateDef, type InvitationTemplateRow } from "./template-format";

export async function fetchCustomTemplateRows(
  admin: any,
  opts: { includeDrafts?: boolean } = {},
): Promise<InvitationTemplateRow[]> {
  let q = admin.from("invitation_templates").select("*").order("created_at", { ascending: true });
  if (!opts.includeDrafts) q = q.eq("status", "published");
  const { data, error } = await q;
  // Before the migration runs the table doesn't exist — that just means no custom templates.
  if (error) return [];
  // Skip a malformed row rather than letting it break every builder and checkout.
  return ((data ?? []) as InvitationTemplateRow[]).filter(
    (r) => r?.id && r.theme?.colors && Array.isArray(r.sections) && r.preview,
  );
}

export async function fetchTemplateCatalog(
  admin: any,
  opts: { includeDrafts?: boolean } = {},
): Promise<WebsiteTemplateDef[]> {
  const rows = await fetchCustomTemplateRows(admin, opts);
  return [...WEBSITE_TEMPLATES, ...rows.map(rowToTemplateDef)];
}
