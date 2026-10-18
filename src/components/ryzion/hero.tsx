import { motion, useScroll, useTransform } from "motion/react";
import { useRef } from "react";
import { getContactEmail } from "@/lib/env";
import { AppShot } from "./app-shot";

export function Hero() {
  const ref = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start start", "end start"] });
  const y = useTransform(scrollYProgress, [0, 1], [0, 120]);
  const opacity = useTransform(scrollYProgress, [0, 0.85], [1, 0]);

  return (
    <section id="top" ref={ref} className="relative pt-36 sm:pt-44 pb-24 overflow-hidden hero-glow">
      {/* A single, static grid wash — the mouse-parallax glow blobs are gone. */}
      <div className="absolute inset-0 grid-lines opacity-50 [mask-image:radial-gradient(ellipse_at_center,black_30%,transparent_75%)]" />

      <motion.div style={{ y, opacity }} className="relative mx-auto max-w-7xl px-6">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
          className="mx-auto flex w-fit items-center gap-2 rounded-full border border-black/10 bg-white/60 backdrop-blur-xl px-3.5 py-1.5 text-[12.5px] text-black/70"
        >
          <span className="relative flex h-1.5 w-1.5">
            <span className="relative rounded-full h-1.5 w-1.5 bg-[#4A5BE0]" />
          </span>
          Now in private beta
        </motion.div>

        <h1 className="mt-8 text-center font-display tracking-[-0.045em] text-[44px] sm:text-[72px] lg:text-[96px] leading-[0.98] font-semibold">
          <RevealLine delay={0.05}>Everything your event</RevealLine>
          <RevealLine delay={0.15}>business runs on —</RevealLine>
          <RevealLine delay={0.25}>
            <span className="text-gradient-accent italic font-serif font-normal">
              in one place.
            </span>
          </RevealLine>
        </h1>

        <motion.p
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.7, delay: 0.5 }}
          className="mx-auto mt-8 max-w-2xl text-center text-[17px] sm:text-[19px] leading-relaxed text-black/60"
        >
          Run your photography studio, planning company, venue, decoration business, catering,
          freelancers and clients from one intelligent operating system.
        </motion.p>

        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.7, delay: 0.65 }}
          className="mt-10 flex flex-wrap items-center justify-center gap-3"
        >
          <CTAButton href="/pricing" primary>
            Start Free →
          </CTAButton>
          {/* A mailto is a real destination today; swap it for a booking page when there is one. */}
          <CTAButton href={`mailto:${getContactEmail()}?subject=Demo%20request`}>
            Book a Demo
          </CTAButton>
        </motion.div>

        {/* Dashboard mockup */}
        <motion.div
          initial={{ opacity: 0, y: 40 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.9, delay: 0.7, ease: [0.22, 1, 0.36, 1] }}
          className="relative mt-20"
        >
          <AppShot
            src="/shots/dashboard.jpg"
            label="ryzionos.com/app"
            alt="The Ryzion OS studio dashboard — revenue, pipeline, upcoming shoots and activity"
            className="mx-auto max-w-5xl"
          />
        </motion.div>

        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 1.2 }}
          className="mt-16 flex flex-col items-center gap-2 text-[11px] uppercase tracking-[0.2em] text-black/40"
        >
          <span>Scroll</span>
          <motion.div
            animate={{ y: [0, 6, 0] }}
            transition={{ duration: 1.6, repeat: Infinity }}
            className="h-8 w-px bg-gradient-to-b from-black/40 to-transparent"
          />
        </motion.div>
      </motion.div>
    </section>
  );
}

function RevealLine({ children, delay = 0 }: { children: React.ReactNode; delay?: number }) {
  return (
    <span className="block overflow-hidden pb-2">
      <motion.span
        initial={{ y: "110%" }}
        animate={{ y: "0%" }}
        transition={{ duration: 0.9, delay, ease: [0.22, 1, 0.36, 1] }}
        className="block"
      >
        {children}
      </motion.span>
    </span>
  );
}

// Plain anchor CTA. The previous "magnetic" mouse-follow springs and the gradient-on-hover
// wash were the AI-landing tell; a solid button with an honest hover state reads as a real
// product. `href` is required so the hero's CTAs are never inert.
function CTAButton({
  children,
  href,
  primary = false,
}: {
  children: React.ReactNode;
  href: string;
  primary?: boolean;
}) {
  return (
    <a
      href={href}
      className={
        primary
          ? "inline-flex items-center rounded-full bg-black px-6 py-3 text-[14px] font-medium text-white shadow-sm transition-colors hover:bg-black/85"
          : "inline-flex items-center rounded-full border border-black/15 bg-white/70 backdrop-blur px-6 py-3 text-[14px] font-medium text-black transition-colors hover:bg-white"
      }
    >
      {children}
    </a>
  );
}
