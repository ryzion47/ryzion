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
  Testimonials,
  FAQ,
  FinalCTA,
  AboutAndDataUse,
  Footer,
} from "@/components/ryzion/rest";
import { getHostname, detectDomainContext } from "../lib/domain";

export const Route = createFileRoute("/")({
  beforeLoad: () => {
    const host = getHostname();
    const context = detectDomainContext(host);

    if (context === "app") {
      throw redirect({ to: "/app" });
    }
    if (context === "studio") {
      throw redirect({ to: "/app" });
    }
    if (context === "client") {
      throw redirect({ to: "/invitations" });
    }
    if (context === "invitation") {
      throw redirect({ to: "/invitations" });
    }
  },
  component: RyzionLanding,
});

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
    <div className="min-h-screen bg-white text-black antialiased selection:bg-[#4A5BE0]/20">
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
        <Testimonials />
        <FAQ />
        <FinalCTA />
        <AboutAndDataUse />
      </main>
      <Footer />
    </div>
  );
}
