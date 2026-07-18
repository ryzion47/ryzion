import { createFileRoute } from "@tanstack/react-router";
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
  Footer,
} from "@/components/ryzion/rest";

export const Route = createFileRoute("/")({
  component: RyzionLanding,
});

function ScrollProgress() {
  const { scrollYProgress } = useScroll();
  const scaleX = useSpring(scrollYProgress, { stiffness: 100, damping: 30, restDelta: 0.001 });
  return (
    <motion.div
      style={{ scaleX }}
      className="fixed top-0 left-0 right-0 h-[2px] bg-gradient-to-r from-[#5B7FFF] via-[#a855f7] to-[#5B7FFF] z-[60] origin-left"
    />
  );
}

function RyzionLanding() {
  return (
    <div className="min-h-screen bg-white text-black antialiased selection:bg-[#5B7FFF]/20">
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
      </main>
      <Footer />
    </div>
  );
}
