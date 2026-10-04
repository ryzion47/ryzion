import { createFileRoute, redirect } from "@tanstack/react-router";
import { motion, useScroll, useSpring } from "motion/react";
import { Nav } from "@/components/ryzion/nav";
import { Hero } from "@/components/ryzion/hero";
import {
  Trusted,
  Problem,
  PlatformOverview,
  Industries,
  Features,
  Integrations,
} from "@/components/ryzion/sections";
import {
  Analytics,
  Pricing,
  // Testimonials, // hidden until real testimonials exist (placeholder reviews removed from the landing page)
  FAQ,
  FinalCTA,
  AboutAndDataUse,
  Footer,
} from "@/components/ryzion/rest";
import { getHostname, detectDomainContext, portfolioTargetFromHost } from "../lib/domain";
import { getPublicPortfolio } from "@/lib/portfolio.functions";
import { PortfolioSite, type PortfolioData } from "@/components/ryzion-app/portfolio-site";
import { StickyMobileCTA } from "@/components/ryzion/sticky-mobile-cta";
import { Waitlist } from "@/components/ryzion/waitlist";
import { isComingSoon } from "@/lib/env";

export const Route = createFileRoute("/")({
  beforeLoad: ({ context }) => {
    const host = (context as { host?: string })?.host || getHostname();
    const domainContext = detectDomainContext(host);

    if (domainContext === "app" || domainContext === "studio") {
      throw redirect({ to: "/app" });
    }
    if (domainContext === "client" || domainContext === "invitation") {
      throw redirect({ to: "/invitations" });
    }
  },
  // A studio subdomain (`<slug>.ryzionos.com`) or a verified custom domain renders that
  // studio's portfolio AT this URL — no redirect, so the branded address stays. The bare
  // marketing/app domains resolve to null here and fall through to the landing page, so the
  // portfolio lookup only runs for actual portfolio hosts.
  loader: async ({ context }): Promise<{ portfolio: PortfolioData }> => {
    const host = (context as { host?: string })?.host || getHostname();
    const target = portfolioTargetFromHost(host);
    if (!target) return { portfolio: null };
    const res = await getPublicPortfolio({
      data: target.kind === "subdomain" ? { slug: target.slug } : { domain: target.domain },
    });
    return { portfolio: (res as any)?.site ? (res as PortfolioData) : null };
  },
  head: ({ loaderData }) => {
    const portfolio = loaderData?.portfolio;
    if (!portfolio) return {};
    // A published studio portfolio is served AT this route on its own
    // subdomain/custom domain. Without portfolio-specific OG tags the share
    // card inherits the marketing og:title/description from the root route,
    // so every studio's link previewed as "Ryzion OS". Override them here.
    const pageTitle = `${portfolio.site.displayName} · Portfolio`;
    const desc =
      portfolio.site.tagline || `${portfolio.site.displayName} — portfolio powered by Ryzion OS.`;
    return {
      meta: [
        { title: pageTitle },
        { name: "description", content: desc },
        { property: "og:title", content: pageTitle },
        { property: "og:description", content: desc },
      ],
    };
  },
  component: RootPage,
});

function RootPage() {
  const { portfolio } = Route.useLoaderData();
  // A published studio portfolio always wins (its own subdomain/custom domain), even during the
  // pre-launch window. Otherwise, when the coming-soon flag is on, the bare marketing host shows
  // the waitlist instead of the full landing.
  if (portfolio) return <PortfolioSite data={portfolio} />;
  if (isComingSoon()) return <Waitlist />;
  return <RyzionLanding />;
}

function ScrollProgress() {
  const { scrollYProgress } = useScroll();
  const scaleX = useSpring(scrollYProgress, { stiffness: 100, damping: 30, restDelta: 0.001 });
  return (
    <motion.div
      style={{ scaleX }}
      className="fixed top-0 left-0 right-0 h-[2px] bg-gradient-to-r from-[#4A5BE0] via-[#7F45DA] to-[#4A5BE0] z-[60] origin-left"
    />
  );
}

function RyzionLanding() {
  return (
    <div className="min-h-screen overflow-x-clip bg-white text-black antialiased selection:bg-[#4A5BE0]/20">
      <ScrollProgress />
      <Nav />
      <main>
        <Hero />
        <Trusted />
        <Problem />
        <PlatformOverview />
        <Industries />
        <Features />
        <Integrations />
        <Analytics />
        <Pricing />
        {/* Testimonials hidden until real customer testimonials are available —
            re-enable by uncommenting this and the import above. */}
        {/* <Testimonials /> */}
        <FAQ />
        <FinalCTA />
        <AboutAndDataUse />
      </main>
      <Footer />
      {/* Spacer so the fixed mobile CTA never covers the footer's last line. */}
      <div className="h-20 md:hidden" />
      <StickyMobileCTA />
    </div>
  );
}
