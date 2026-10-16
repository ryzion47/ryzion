import { motion, useScroll, useTransform } from "motion/react";
import { useRef } from "react";
import { getContactEmail } from "@/lib/env";
import {
  Calendar,
  BarChart3,
  Image as ImageIcon,
  Receipt,
  Sparkles,
  Users,
  CheckSquare,
  Heart,
} from "lucide-react";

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
          <DashboardMockup />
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

function DashboardMockup() {
  return (
    <div className="relative mx-auto max-w-6xl">
      <div className="relative rounded-[28px] border border-black/10 bg-white/80 backdrop-blur-2xl shadow-[0_30px_70px_-30px_rgba(0,0,0,0.25)] p-3 sm:p-4">
        {/* topbar */}
        <div className="flex items-center gap-1.5 px-2 py-2">
          <span className="h-2.5 w-2.5 rounded-full bg-black/15" />
          <span className="h-2.5 w-2.5 rounded-full bg-black/15" />
          <span className="h-2.5 w-2.5 rounded-full bg-black/15" />
          <span className="ml-4 text-[11px] text-black/40 font-mono">ryzionos.com/dashboard</span>
        </div>

        <div className="grid grid-cols-12 gap-3 rounded-2xl bg-[#f6f7fa] p-3 sm:p-4">
          {/* sidebar */}
          <div className="col-span-2 hidden sm:flex flex-col gap-1 rounded-xl bg-white/70 border border-black/5 p-2">
            {["Overview", "Leads", "Projects", "Gallery", "Invoices", "Staff", "AI"].map((s, i) => (
              <div
                key={s}
                className={`text-[11px] px-2 py-1.5 rounded-lg ${
                  i === 0 ? "bg-black text-white" : "text-black/60"
                }`}
              >
                {s}
              </div>
            ))}
          </div>

          {/* main */}
          <div className="col-span-12 sm:col-span-10 grid grid-cols-6 gap-3">
            <StatCard
              label="Revenue"
              value="₹12.4L"
              delta="+24%"
              icon={<BarChart3 className="h-3.5 w-3.5" />}
            />
            <StatCard
              label="Bookings"
              value="187"
              delta="+12%"
              icon={<Calendar className="h-3.5 w-3.5" />}
            />
            <StatCard
              label="Clients"
              value="94"
              delta="+8%"
              icon={<Users className="h-3.5 w-3.5" />}
            />

            {/* A dedicated dark card rather than FloatCard — FloatCard's base `bg-white/80`
                wins over a passed `bg-black` in the cascade, so the AI panel rendered white. */}
            <div className="col-span-3 row-span-2 rounded-xl border border-white/10 bg-black text-white p-3 shadow-[0_2px_8px_-2px_rgba(0,0,0,0.05)]">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-[11px] text-white/70">
                  <Sparkles className="h-3.5 w-3.5 text-[#9BA5F4]" /> Ryzion AI
                </div>
                <span className="text-[10px] rounded-full bg-white/10 px-2 py-0.5">Live</span>
              </div>
              <div className="mt-3 text-[13px] leading-relaxed">
                Draft an <span className="text-[#9BA5F4]">invoice</span> for Arjun & Kavya's Udaipur
                event — 5-day package.
              </div>
              <div className="mt-3 flex gap-1.5">
                {["Contract", "Timeline", "Caption", "Seating"].map((t) => (
                  <span key={t} className="text-[10px] rounded-full bg-white/10 px-2 py-1">
                    {t}
                  </span>
                ))}
              </div>
              <div className="mt-3 h-1 rounded-full bg-white/10 overflow-hidden">
                <motion.div
                  className="h-full w-1/2 bg-[#6B78E8]"
                  animate={{ x: ["-100%", "200%"] }}
                  transition={{ duration: 2.4, repeat: Infinity, ease: "linear" }}
                />
              </div>
            </div>

            <FloatCard className="col-span-3">
              <div className="flex items-center gap-2 text-[11px] text-black/60">
                <Calendar className="h-3.5 w-3.5" /> Upcoming
              </div>
              <div className="mt-2 space-y-1.5">
                {[
                  ["Sat", "Rhea × Kabir · Goa"],
                  ["Sun", "Sangeet — Studio 12"],
                  ["Wed", "Site visit · Taj Falaknuma"],
                ].map(([d, n]) => (
                  <div key={n} className="flex items-center gap-2 text-[11.5px]">
                    <span className="w-8 text-black/40 font-mono">{d}</span>
                    <span className="text-black/80 truncate">{n}</span>
                  </div>
                ))}
              </div>
            </FloatCard>

            <FloatCard className="col-span-2">
              <div className="flex items-center gap-2 text-[11px] text-black/60">
                <ImageIcon className="h-3.5 w-3.5" /> Gallery
              </div>
              <div className="mt-2 grid grid-cols-3 gap-1">
                {Array.from({ length: 6 }).map((_, i) => (
                  <div key={i} className="aspect-square rounded-md bg-black/[0.06]" />
                ))}
              </div>
            </FloatCard>

            <FloatCard className="col-span-2">
              <div className="flex items-center gap-2 text-[11px] text-black/60">
                <Receipt className="h-3.5 w-3.5" /> Invoices
              </div>
              <div className="mt-2 text-[20px] font-semibold tracking-tight">₹3.2L</div>
              <div className="text-[10px] text-emerald-600">4 paid · 2 pending</div>
            </FloatCard>

            <FloatCard className="col-span-2">
              <div className="flex items-center gap-2 text-[11px] text-black/60">
                <CheckSquare className="h-3.5 w-3.5" /> Tasks
              </div>
              <div className="mt-2 space-y-1">
                {["Send album proof", "Confirm florist", "Call Suresh"].map((t) => (
                  <div key={t} className="flex items-center gap-1.5 text-[11px] text-black/70">
                    <span className="h-3 w-3 rounded-sm border border-black/20" />
                    {t}
                  </div>
                ))}
              </div>
            </FloatCard>
          </div>
        </div>
      </div>

      {/* Phone */}
      <motion.div
        initial={{ opacity: 0, x: 40, y: 20 }}
        animate={{ opacity: 1, x: 0, y: 0 }}
        transition={{ delay: 1, duration: 0.9 }}
        className="hidden md:block absolute -right-6 -bottom-14 w-[200px] rounded-[32px] border border-black/10 bg-white shadow-xl p-2 rotate-6"
      >
        <div className="rounded-[24px] bg-neutral-900 p-3 text-white h-[380px] flex flex-col">
          <div className="flex items-center justify-between text-[10px] text-white/60">
            <span>Ryzion OS</span>
            <Heart className="h-3 w-3" />
          </div>
          <div className="mt-6 text-[13px] font-medium">Priya × Rohan</div>
          <div className="mt-1 text-[10px] text-white/50">14 Feb · Udaipur</div>
          <div className="mt-4 rounded-xl bg-white/10 p-2">
            <div className="text-[9px] text-white/60">Countdown</div>
            <div className="text-[22px] font-semibold">72 days</div>
          </div>
          <div className="mt-2 grid grid-cols-3 gap-1">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="aspect-square rounded-md bg-white/10" />
            ))}
          </div>
          <div className="mt-auto rounded-full bg-[#4A5BE0] text-center text-[11px] py-1.5">
            RSVP
          </div>
        </div>
      </motion.div>
    </div>
  );
}

function StatCard({
  label,
  value,
  delta,
  icon,
}: {
  label: string;
  value: string;
  delta: string;
  icon: React.ReactNode;
}) {
  return (
    <FloatCard className="col-span-2">
      <div className="flex items-center justify-between text-[11px] text-black/60">
        <span className="flex items-center gap-1.5">
          {icon} {label}
        </span>
        <span className="text-emerald-600">{delta}</span>
      </div>
      <div className="mt-1 text-[22px] font-semibold tracking-tight">{value}</div>
      <div className="mt-2 flex items-end gap-0.5 h-6">
        {[3, 5, 4, 6, 5, 7, 6, 8, 7, 9, 8, 10].map((h, i) => (
          <div
            key={i}
            className="flex-1 rounded-sm bg-[#4A5BE0]/40"
            style={{ height: `${h * 8}%` }}
          />
        ))}
      </div>
    </FloatCard>
  );
}

function FloatCard({
  children,
  className = "",
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`rounded-xl border border-black/5 bg-white/80 backdrop-blur-xl p-3 shadow-[0_2px_8px_-2px_rgba(0,0,0,0.05)] ${className}`}
    >
      {children}
    </div>
  );
}
