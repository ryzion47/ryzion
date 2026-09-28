import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  validatePortfolioSlug,
  normalizePortfolioSlug,
  suggestPortfolioSlug,
} from "@/lib/portfolio-slug";

/* eslint-disable @typescript-eslint/no-explicit-any */

/**
 * Portfolio Site — server functions.
 *
 * A studio's public business portfolio (photos + videos) at `<slug>.ryzionos.com` (or a custom
 * domain), free to view and download. One site per organisation, stored in `portfolio_sites`;
 * `sections` curate over the studio's EXISTING gallery_albums / storage_assets (no media is
 * copied). The editor functions are org-gated (requireSupabaseAuth + the RLS on the table); the
 * public render (`getPublicPortfolio`) is anonymous and reads through the service role, so it
 * exposes only published sites and never the table itself.
 */

/** Columns the editor reads/writes. */
const SITE_COLUMNS =
  "id, organization_id, slug, is_published, display_name, tagline, about_md, contact_email, contact_phone, socials, theme, sections, custom_domain, custom_domain_verified";

async function callerOrgId(admin: any, userId: string): Promise<string | null> {
  const { data } = await admin
    .from("profiles")
    .select("current_organization_id")
    .eq("id", userId)
    .maybeSingle();
  return data?.current_organization_id ?? null;
}

/**
 * The caller's portfolio, minted with sensible defaults on first open (a suggested slug from
 * the studio name, the studio's display name). Returns the row plus the studio name so the
 * editor can show a preview URL.
 */
export const getMyPortfolio = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const admin = supabaseAdmin as any;
    const orgId = await callerOrgId(admin, context.userId);
    if (!orgId) throw new Error("Finish setting up your studio before creating a portfolio site.");

    const { data: org } = await admin
      .from("organizations")
      .select("id, name")
      .eq("id", orgId)
      .maybeSingle();
    const studioName = org?.name ?? "";

    const existing = await admin
      .from("portfolio_sites")
      .select(SITE_COLUMNS)
      .eq("organization_id", orgId)
      .maybeSingle();
    if (existing.data) return { site: existing.data, studioName };

    const seed = {
      organization_id: orgId,
      display_name: studioName || null,
      slug: null as string | null,
    };
    const created = await admin
      .from("portfolio_sites")
      .insert(seed)
      .select(SITE_COLUMNS)
      .maybeSingle();
    if (created.error) throw new Error(created.error.message);
    return {
      site: created.data,
      studioName,
      suggestedSlug: suggestPortfolioSlug(studioName),
    };
  });

/** Is a slug both well-formed (allowed chars, not reserved) and unclaimed by another studio? */
export const checkPortfolioSlug = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => z.object({ slug: z.string().trim().max(64) }).parse(d))
  .handler(async ({ data, context }) => {
    const check = validatePortfolioSlug(data.slug);
    if (!check.ok) return { available: false, slug: check.slug, reason: check.reason };

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const admin = supabaseAdmin as any;
    const orgId = await callerOrgId(admin, context.userId);

    // Taken only if ANOTHER org holds it — the caller keeping their own slug is fine.
    const { data: holder } = await admin
      .from("portfolio_sites")
      .select("organization_id")
      .eq("slug", check.slug)
      .maybeSingle();
    if (holder && holder.organization_id !== orgId) {
      return { available: false, slug: check.slug, reason: "taken" as const };
    }
    return { available: true, slug: check.slug, reason: null };
  });

const SaveInput = z.object({
  slug: z.string().trim().max(64).nullable().optional(),
  displayName: z.string().trim().max(120).nullable().optional(),
  tagline: z.string().trim().max(240).nullable().optional(),
  aboutMd: z.string().max(8000).nullable().optional(),
  contactEmail: z.string().trim().max(160).nullable().optional(),
  contactPhone: z.string().trim().max(40).nullable().optional(),
  socials: z.record(z.string(), z.string()).optional(),
  theme: z.record(z.string(), z.any()).optional(),
  sections: z
    .array(
      z.object({
        id: z.string(),
        title: z.string().max(120).optional().default(""),
        kind: z.enum(["gallery", "about", "contact"]),
        album_id: z.string().uuid().nullable().optional(),
        asset_ids: z.array(z.string().uuid()).optional(),
      }),
    )
    .max(50)
    .optional(),
  isPublished: z.boolean().optional(),
});

/**
 * Save the caller's portfolio. The write itself is RLS-gated to the caller's org, but we scope
 * the update by organization_id too (defence in depth). Slug is re-validated server-side — the
 * client check is only UX — and a slug already held by another org is refused.
 */
export const savePortfolio = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => SaveInput.parse(d))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const admin = supabaseAdmin as any;
    const orgId = await callerOrgId(admin, context.userId);
    if (!orgId) throw new Error("No active studio.");

    const patch: Record<string, any> = { updated_at: new Date().toISOString() };

    if (data.slug !== undefined) {
      if (data.slug === null || data.slug === "") {
        patch.slug = null;
      } else {
        const check = validatePortfolioSlug(data.slug);
        if (!check.ok) throw new Error(`That address can't be used (${check.reason}).`);
        const { data: holder } = await admin
          .from("portfolio_sites")
          .select("organization_id")
          .eq("slug", check.slug)
          .maybeSingle();
        if (holder && holder.organization_id !== orgId) {
          throw new Error("That address is already taken.");
        }
        patch.slug = check.slug;
      }
    }
    if (data.displayName !== undefined) patch.display_name = data.displayName || null;
    if (data.tagline !== undefined) patch.tagline = data.tagline || null;
    if (data.aboutMd !== undefined) patch.about_md = data.aboutMd || null;
    if (data.contactEmail !== undefined) patch.contact_email = data.contactEmail || null;
    if (data.contactPhone !== undefined) patch.contact_phone = data.contactPhone || null;
    if (data.socials !== undefined) patch.socials = data.socials;
    if (data.theme !== undefined) patch.theme = data.theme;
    if (data.sections !== undefined) patch.sections = data.sections;
    if (data.isPublished !== undefined) patch.is_published = data.isPublished;

    // Publishing requires a slug — a site with no address cannot go live.
    if (patch.is_published === true) {
      const { data: cur } = await admin
        .from("portfolio_sites")
        .select("slug")
        .eq("organization_id", orgId)
        .maybeSingle();
      const finalSlug = patch.slug !== undefined ? patch.slug : cur?.slug;
      if (!finalSlug) throw new Error("Choose your site address before publishing.");
    }

    const { data: saved, error } = await admin
      .from("portfolio_sites")
      .update(patch)
      .eq("organization_id", orgId)
      .select(SITE_COLUMNS)
      .maybeSingle();
    if (error) throw new Error(error.message);
    return { ok: true, site: saved };
  });

/** A public asset, ready for the browser: a display URL (webp when built, else original) and a
 *  full-resolution download URL (the original) — downloads are free, so both are just signed. */
type PublicAsset = {
  id: string;
  name: string;
  url: string;
  downloadUrl: string;
  mime: string | null;
  isVideo: boolean;
  width: number | null;
  height: number | null;
};

/**
 * The public portfolio for a slug (or custom domain), rendered anonymously. Returns null unless
 * the site exists AND is published, so an unpublished draft is invisible. Reads through the
 * service role: no portfolio table is exposed to anon, and only the assets the site actually
 * curates are signed and returned.
 */
export const getPublicPortfolio = createServerFn({ method: "POST" })
  .validator((d: unknown) =>
    z
      .object({
        slug: z.string().trim().max(64).optional(),
        domain: z.string().trim().max(255).optional(),
      })
      .parse(d),
  )
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const admin = supabaseAdmin as any;

    const slug = data.slug ? normalizePortfolioSlug(data.slug) : "";
    let q = admin.from("portfolio_sites").select(SITE_COLUMNS).eq("is_published", true);
    if (slug) q = q.eq("slug", slug);
    else if (data.domain) q = q.eq("custom_domain", data.domain).eq("custom_domain_verified", true);
    else return { site: null };

    const { data: site } = await q.maybeSingle();
    if (!site) return { site: null };

    // Studio identity for the header (name + logo). Logo is an object key → sign it.
    const { data: org } = await admin
      .from("organizations")
      .select("id, name, logo_url")
      .eq("id", site.organization_id)
      .maybeSingle();

    const { getStorageProvider } = await import("../storage/storage.service");
    const provider = await getStorageProvider();

    const signOne = async (a: any): Promise<PublicAsset> => {
      const isVideo = typeof a.mime === "string" && a.mime.startsWith("video/");
      // Serve the ORIGINAL — the same thing the client portal signs, which is always present.
      // The webp derivative is an optimisation we can layer back on once the pipeline's status
      // is trustworthy (on dev even a "ready" webp 404'd), but for a public site that must
      // simply work, the original is the reliable choice.
      const orig = await provider.signGet(a.path, 3600).catch(() => null);
      const disp = orig;
      return {
        id: a.id,
        name: a.original_name ?? "photo",
        // Video has no webp derivative, so always play the original.
        url: (isVideo ? orig?.url : disp?.url) ?? orig?.url ?? "",
        downloadUrl: orig?.url ?? "",
        mime: a.mime ?? null,
        isVideo,
        width: a.width ?? null,
        height: a.height ?? null,
      };
    };

    // Resolve each gallery section's assets: an explicit asset_ids list wins, else the whole
    // album. Only assets that belong to THIS org are ever signed.
    const sections = Array.isArray(site.sections) ? site.sections : [];
    const resolvedSections = await Promise.all(
      sections.map(async (s: any) => {
        if (s.kind !== "gallery") return { ...s, assets: [] as PublicAsset[] };
        let rows: any[] = [];
        if (Array.isArray(s.asset_ids) && s.asset_ids.length > 0) {
          const { data } = await admin
            .from("storage_assets")
            .select("id,original_name,path,derivatives,mime,width,height,album_id,webp_status")
            .in("id", s.asset_ids)
            .eq("organization_id", site.organization_id);
          // Preserve the curated order.
          const byId = new Map((data ?? []).map((r: any) => [r.id, r]));
          rows = s.asset_ids.map((id: string) => byId.get(id)).filter(Boolean);
        } else if (s.album_id) {
          const { data } = await admin
            .from("storage_assets")
            .select("id,original_name,path,derivatives,mime,width,height,album_id,webp_status")
            .eq("album_id", s.album_id)
            .eq("organization_id", site.organization_id)
            .order("created_at", { ascending: true });
          rows = data ?? [];
        }
        const assets = await Promise.all(rows.map(signOne));
        return { ...s, assets };
      }),
    );

    let logoUrl: string | null = null;
    if (org?.logo_url) {
      logoUrl = await provider
        .signGet(org.logo_url, 3600)
        .then((s) => s.url)
        .catch(() => null);
    }

    return {
      site: {
        slug: site.slug,
        displayName: site.display_name || org?.name || "Portfolio",
        tagline: site.tagline,
        aboutMd: site.about_md,
        contactEmail: site.contact_email,
        contactPhone: site.contact_phone,
        socials: site.socials ?? {},
        theme: site.theme ?? {},
      },
      studio: { name: org?.name ?? "", logoUrl },
      sections: resolvedSections,
    };
  });

/** Normalize a custom domain: strip protocol/path/port, lowercase, trim a trailing dot. */
function normalizeDomain(input: string): string {
  return String(input ?? "")
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/\/.*$/, "")
    .replace(/:.*$/, "")
    .replace(/\.$/, "");
}

const DOMAIN_RE = /^(?=.{4,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/;

/**
 * Point a studio's own domain (e.g. `studio.com`) at their portfolio. Stores the domain
 * unverified with a fresh verification token, and returns the DNS TXT record the studio must
 * add. The domain does not resolve to the portfolio until verifyCustomDomain confirms the TXT
 * record — so nobody can hijack a domain they don't control.
 */
export const setCustomDomain = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => z.object({ domain: z.string().trim().max(253) }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const admin = supabaseAdmin as any;
    const orgId = await callerOrgId(admin, context.userId);
    if (!orgId) throw new Error("No active studio.");

    const domain = normalizeDomain(data.domain);
    if (!domain) {
      // Clearing the custom domain.
      const { error } = await admin
        .from("portfolio_sites")
        .update({
          custom_domain: null,
          custom_domain_verified: false,
          custom_domain_verify_token: null,
          updated_at: new Date().toISOString(),
        })
        .eq("organization_id", orgId);
      if (error) throw new Error(error.message);
      return { ok: true, cleared: true };
    }
    if (!DOMAIN_RE.test(domain)) throw new Error("That doesn't look like a valid domain.");
    // A ryzionos.com host is never a "custom" domain.
    if (domain.endsWith("ryzionos.com")) throw new Error("Use a domain you own, not ryzionos.com.");

    const token = "ryzion-verify=" + crypto.randomUUID().replace(/-/g, "");

    const { error } = await admin
      .from("portfolio_sites")
      .update({
        custom_domain: domain,
        custom_domain_verified: false,
        custom_domain_verify_token: token,
        updated_at: new Date().toISOString(),
      })
      .eq("organization_id", orgId);
    if (error) {
      if ((error as any).code === "23505") throw new Error("That domain is already in use.");
      throw new Error(error.message);
    }

    return {
      ok: true,
      domain,
      verified: false,
      // What the studio adds at their DNS provider to prove ownership, then a CNAME to point
      // the domain at the app (the exact CNAME target is environment infra — see the report).
      dns: {
        txtName: `_ryzion-verify.${domain}`,
        txtValue: token,
        cnameName: domain,
        cnameTarget: "cname.ryzionos.com",
      },
    };
  });

/**
 * Check the studio's domain actually carries our verification TXT record, and mark it verified
 * if so. Only a verified domain resolves to the portfolio (getPublicPortfolio requires it).
 */
export const verifyCustomDomain = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const admin = supabaseAdmin as any;
    const orgId = await callerOrgId(admin, context.userId);
    if (!orgId) throw new Error("No active studio.");

    const { data: site } = await admin
      .from("portfolio_sites")
      .select("custom_domain, custom_domain_verify_token")
      .eq("organization_id", orgId)
      .maybeSingle();
    if (!site?.custom_domain || !site.custom_domain_verify_token) {
      throw new Error("Add a custom domain first.");
    }

    let found = false;
    try {
      const dns = await import("node:dns");
      const records = await dns.promises.resolveTxt(`_ryzion-verify.${site.custom_domain}`);
      const flat = records.map((chunks) => chunks.join(""));
      found = flat.some((r) => r.trim() === site.custom_domain_verify_token);
    } catch (err) {
      // NXDOMAIN / no record yet — not verified, but not a hard error the UI should crash on.
      console.warn("[portfolio] TXT lookup failed:", (err as Error).message);
      return { verified: false, reason: "no_record" as const };
    }

    if (!found) return { verified: false, reason: "mismatch" as const };

    const { error } = await admin
      .from("portfolio_sites")
      .update({ custom_domain_verified: true, updated_at: new Date().toISOString() })
      .eq("organization_id", orgId);
    if (error) throw new Error(error.message);
    return { verified: true, reason: null };
  });
