import { createFileRoute } from "@tanstack/react-router";
import { getRootDomain } from "@/lib/env";

/**
 * Dynamic sitemap at /sitemap.xml.
 *
 * Replaces the old static public/sitemap.xml so that published studio portfolios (which are
 * created at runtime) get indexed alongside the fixed marketing pages. The marketing URLs are
 * hardcoded here as the authoritative core, so if the portfolio query fails — e.g. the
 * portfolio_sites table isn't migrated on an environment yet — the sitemap still renders the core
 * pages instead of 500ing. Portfolios are listed at the apex /p/<slug> form, which works with or
 * without wildcard-subdomain DNS being live.
 */

type Entry = { path: string; changefreq: string; priority: string };

const STATIC_ENTRIES: Entry[] = [
  { path: "/", changefreq: "daily", priority: "1.0" },
  { path: "/pricing", changefreq: "weekly", priority: "0.8" },
  { path: "/login", changefreq: "monthly", priority: "0.5" },
  { path: "/signup", changefreq: "monthly", priority: "0.5" },
  { path: "/privacy", changefreq: "yearly", priority: "0.3" },
  { path: "/terms", changefreq: "yearly", priority: "0.3" },
  { path: "/security", changefreq: "yearly", priority: "0.3" },
  { path: "/dpa", changefreq: "yearly", priority: "0.3" },
];

function urlTag(loc: string, changefreq: string, priority: string): string {
  return `  <url>\n    <loc>${loc}</loc>\n    <changefreq>${changefreq}</changefreq>\n    <priority>${priority}</priority>\n  </url>`;
}

export const Route = createFileRoute("/sitemap.xml")({
  server: {
    handlers: {
      GET: async () => {
        const origin = `https://${getRootDomain()}`;
        const urls: string[] = STATIC_ENTRIES.map((e) =>
          urlTag(`${origin}${e.path}`, e.changefreq, e.priority),
        );

        // Published portfolios — best-effort. Never let a DB hiccup break the sitemap.
        try {
          const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
          // portfolio_sites is not in the generated Supabase types yet, so query untyped —
          // the same `as any` escape hatch portfolio.functions.ts uses for this table.
          const admin = supabaseAdmin as any;
          const { data } = await admin
            .from("portfolio_sites")
            .select("slug, updated_at")
            .eq("is_published", true)
            .not("slug", "is", null)
            .limit(5000);
          for (const row of (data ?? []) as Array<{ slug: string | null }>) {
            if (!row.slug) continue;
            urls.push(urlTag(`${origin}/p/${row.slug}`, "weekly", "0.6"));
          }
        } catch {
          /* fall through with just the static entries */
        }

        const xml =
          `<?xml version="1.0" encoding="UTF-8"?>\n` +
          `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
          urls.join("\n") +
          `\n</urlset>\n`;

        return new Response(xml, {
          status: 200,
          headers: {
            "Content-Type": "application/xml; charset=utf-8",
            "Cache-Control": "public, max-age=3600",
          },
        });
      },
    },
  },
});
