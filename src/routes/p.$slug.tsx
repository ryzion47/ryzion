import { createFileRoute } from "@tanstack/react-router";
import { getPublicPortfolio } from "@/lib/portfolio.functions";
import { PortfolioSite, type PortfolioData } from "@/components/ryzion-app/portfolio-site";

/**
 * Public portfolio at `/p/:slug` — works today with no DNS. The same render also backs
 * `<slug>.ryzionos.com` once the wildcard subdomain is wired (a thin host→slug resolver).
 * Anonymous: the loader reads through getPublicPortfolio (service role), which returns only a
 * PUBLISHED site.
 */
export const Route = createFileRoute("/p/$slug")({
  loader: async ({ params }): Promise<PortfolioData> => {
    const res = await getPublicPortfolio({ data: { slug: params.slug } });
    return (res as any)?.site ? (res as PortfolioData) : null;
  },
  head: ({ loaderData }) => ({
    meta: [
      { title: loaderData?.site ? `${loaderData.site.displayName} · Portfolio` : "Portfolio" },
    ],
  }),
  component: PortfolioRoute,
});

function PortfolioRoute() {
  const data = Route.useLoaderData();
  return <PortfolioSite data={data} />;
}
