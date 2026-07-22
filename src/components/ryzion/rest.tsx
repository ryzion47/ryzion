import { motion } from "motion/react";
import { useState } from "react";
import { Check, Plus, Minus, Star, ArrowRight } from "lucide-react";
import { SectionEyebrow, SectionHeadline } from "./sections";

/* ---------- Analytics ---------- */
export function Analytics() {
  const stats = [
    ["Revenue", "₹42.8L", "+38%"],
    ["Bookings", "1,284", "+22%"],
    ["Clients", "612", "+16%"],
    ["Projects", "348", "+41%"],
    ["Growth", "3.2×", "YoY"],
    ["Storage", "128 TB", "in-cloud"],
    ["AI Credits", "24.5k", "used"],
    ["Performance", "99.98%", "uptime"],
  ] as const;

  return (
    <section className="py-32 bg-[#050505] text-white relative overflow-hidden">
      <div className="absolute inset-0 grid-lines-dark opacity-60 [mask-image:radial-gradient(ellipse_at_center,black_20%,transparent_75%)]" />
      <div className="absolute -top-40 left-1/2 -translate-x-1/2 h-[500px] w-[900px] rounded-full bg-[radial-gradient(closest-side,rgba(91,127,255,0.25),transparent)]" />

      <div className="relative mx-auto max-w-7xl px-6">
        <p className="text-center text-[11px] uppercase tracking-[0.28em] text-white/40">
          Analytics
        </p>
        <motion.h2
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          className="mt-4 text-center font-display text-4xl sm:text-6xl lg:text-[80px] font-semibold tracking-[-0.04em] leading-[0.98]"
        >
          The numbers behind
          <br />
          <span className="italic font-serif font-normal bg-gradient-to-r from-[#a5b8ff] via-white to-[#d4b8ff] bg-clip-text text-transparent">
            every decision.
          </span>
        </motion.h2>

        <div className="mt-16 grid grid-cols-2 md:grid-cols-4 gap-3">
          {stats.map(([l, v, d], i) => (
            <motion.div
              key={l}
              initial={{ opacity: 0, y: 30 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ delay: i * 0.06 }}
              className="rounded-2xl border border-white/10 bg-white/[0.03] backdrop-blur-xl p-6 hover:border-white/25 hover:bg-white/[0.06] transition-all"
            >
              <div className="text-[11px] uppercase tracking-widest text-white/40">{l}</div>
              <div className="mt-3 text-4xl font-semibold tracking-tight">{v}</div>
              <div className="mt-1 text-[12px] text-[#a5b8ff]">{d}</div>
            </motion.div>
          ))}
        </div>
      </div>
    </section>
  );
}

/* ---------- Pricing ---------- */
const plans = [
  {
    name: "Free",
    tag: "Perfect for Couples",
    price: "₹499",
    unit: "per website",
    features: [
      "One Wedding Website",
      "RSVP & Guest Management",
      "Basic Invitation",
      "14 Days Editing",
    ],
    disabled: ["CRM", "Staff", "Gallery"],
    cta: "Get started",
    highlight: false,
    dark: false,
  },
  {
    name: "Creator",
    tag: "Perfect for Freelancers",
    price: "₹1,999",
    unit: "per month",
    features: [
      "Gallery Delivery",
      "Website Builder",
      "Portfolio",
      "Unlimited Clients",
      "Basic Storage",
    ],
    disabled: ["Staff Portal"],
    cta: "Start Creator",
    highlight: false,
    dark: false,
  },
  {
    name: "Pro",
    tag: "Photography Studios",
    price: "₹4,999",
    unit: "per month",
    features: [
      "Complete CRM",
      "Staff & Attendance",
      "Payroll",
      "Gallery Delivery",
      "Ryzion AI",
      "Projects",
      "Client Portal",
      "Website Builder",
    ],
    disabled: [],
    cta: "Start Pro trial",
    highlight: true,
    dark: true,
  },
  {
    name: "Enterprise",
    tag: "Agencies & Groups",
    price: "Custom",
    unit: "let's talk",
    features: [
      "Unlimited Everything",
      "White Label",
      "Custom Domain",
      "API Access",
      "Multiple Branches",
      "Dedicated Support",
    ],
    disabled: [],
    cta: "Book a call",
    highlight: false,
    dark: false,
  },
];

export function Pricing() {
  return (
    <section id="pricing" className="py-32 bg-white relative overflow-hidden">
      {/* Background decoration */}
      <div className="absolute inset-0 grid-lines opacity-40 [mask-image:radial-gradient(ellipse_at_center,black_20%,transparent_75%)]" />
      <div className="mx-auto max-w-7xl px-6 relative">
        <SectionEyebrow>Pricing</SectionEyebrow>
        <SectionHeadline>
          Flexible options.
          <br />
          <span className="italic font-serif font-normal text-purple-600 bg-gradient-to-r from-[#5B7FFF] to-[#a855f7] bg-clip-text text-transparent">
            Transparent growth.
          </span>
        </SectionHeadline>
        <p className="mt-6 text-center text-black/55 max-w-xl mx-auto">
          Start for free, configure your event website, or scale your corporate agency. Pay for what
          you actually use.
        </p>

        {/* 2-Column Grid representing Personal vs Business */}
        <div className="mt-16 grid md:grid-cols-2 gap-8 max-w-5xl mx-auto">
          {/* Personal teaser */}
          <div className="rounded-3xl border border-black/10 bg-black/[0.01] p-8 md:p-10 flex flex-col justify-between hover:border-black/20 hover:bg-black/[0.02] transition-all">
            <div>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-700">
                For Individuals
              </span>
              <h3 className="mt-4 text-2xl font-semibold">Personal & Event Plans</h3>
              <p className="mt-3 text-black/60 text-sm leading-relaxed">
                Best for single events, photography portfolios, or wedding websites. Simple
                pay-per-event pricing with no monthly subscription.
              </p>
              <div className="mt-6 flex items-baseline gap-2">
                <span className="text-sm text-black/50 font-medium">Starting at</span>
                <span className="text-3xl font-bold tracking-tight">₹499</span>
                <span className="text-xs text-black/55 uppercase tracking-wider">one-time</span>
              </div>
              <ul className="mt-8 space-y-3 text-sm text-black/70">
                <li className="flex items-center gap-2.5">
                  <Check className="h-4 w-4 text-[#5B7FFF] shrink-0" />
                  <span>1 Event Website + RSVP</span>
                </li>
                <li className="flex items-center gap-2.5">
                  <Check className="h-4 w-4 text-[#5B7FFF] shrink-0" />
                  <span>Guest & QR Check-in Management</span>
                </li>
                <li className="flex items-center gap-2.5">
                  <Check className="h-4 w-4 text-[#5B7FFF] shrink-0" />
                  <span>Interactive Photo Gallery & Invites</span>
                </li>
              </ul>
            </div>
            <a
              href="/pricing"
              className="mt-8 block w-full rounded-full bg-black hover:bg-black/90 py-3 text-center text-sm font-semibold text-white shadow-md transition-all"
            >
              Explore Personal Plans →
            </a>
          </div>

          {/* Business teaser */}
          <div className="rounded-3xl border-2 border-[#a855f7]/20 bg-black text-white p-8 md:p-10 flex flex-col justify-between relative overflow-hidden shadow-[0_30px_60px_-15px_rgba(91,127,255,0.15)]">
            <div className="absolute top-0 right-0 h-40 w-40 rounded-full bg-[radial-gradient(closest-side,rgba(168,85,247,0.15),transparent)] pointer-events-none" />
            <div>
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-[#5B7FFF] to-[#a855f7] px-3 py-1 text-xs font-semibold text-white">
                  For Businesses
                </span>
                <span className="text-xs font-medium text-purple-300">Save 20% Yearly</span>
              </div>
              <h3 className="mt-4 text-2xl font-semibold">Creative & Agency Suite</h3>
              <p className="mt-3 text-white/70 text-sm leading-relaxed">
                Complete Event Operating System. Built for wedding planners, event planners, photography studios, videographers, decorators, agencies, freelancers and event companies.
              </p>
              <div className="mt-6 flex items-baseline gap-2">
                <span className="text-sm text-white/50 font-medium">Starting at</span>
                <span className="text-3xl font-bold tracking-tight">₹599</span>
                <span className="text-xs text-white/60 uppercase tracking-wider">/ month</span>
              </div>
              <ul className="mt-8 space-y-3 text-sm text-white/80">
                <li className="flex items-center gap-2.5">
                  <Check className="h-4 w-4 text-[#a5b8ff] shrink-0" />
                  <span>Team CRM, Invoices & Workspace Tasks</span>
                </li>
                <li className="flex items-center gap-2.5">
                  <Check className="h-4 w-4 text-[#a5b8ff] shrink-0" />
                  <span>Client & Staff Portals with Uptime SLA</span>
                </li>
                <li className="flex items-center gap-2.5">
                  <Check className="h-4 w-4 text-[#a5b8ff] shrink-0" />
                  <span>Ryzion AI Assistant & White Label Options</span>
                </li>
              </ul>
            </div>
            <a
              href="/pricing"
              className="mt-8 block w-full rounded-full bg-white hover:bg-white/90 py-3 text-center text-sm font-semibold text-black shadow-md transition-all"
            >
              Configure & Calculate Cost →
            </a>
          </div>
        </div>

        <div className="mt-16 text-center">
          <a
            href="/pricing"
            className="inline-flex items-center gap-2 text-sm font-semibold text-black/70 hover:text-black transition-colors"
          >
            <span>Compare all plans and features</span>
            <ArrowRight className="h-4 w-4" />
          </a>
        </div>
      </div>
    </section>
  );
}

/* ---------- Testimonials ---------- */
const tData = [
  {
    quote:
      "Ryzion replaced seven tools in a weekend. Our studio ships faster, invoices sooner, and our clients think we're a billion-dollar brand.",
    name: "Aditi Kapoor",
    role: "Founder, Kapoor Studios",
    avatar: "AK",
    tint: "from-[#5B7FFF] to-[#a855f7]",
  },
  {
    quote:
      "The AI drafts contracts in the tone of our brand, remembers every couple's story, and quietly runs the ops behind the scenes.",
    name: "Vikram Sethi",
    role: "Lead Planner, Ivory Weddings",
    avatar: "VS",
    tint: "from-black to-neutral-700",
  },
  {
    quote:
      "The client portal is my favorite thing. Brides text me screenshots of it — it looks that beautiful on their phone.",
    name: "Neha R.",
    role: "Creative Director, Bloom Decor",
    avatar: "NR",
    tint: "from-[#a855f7] to-[#5B7FFF]",
  },
  {
    quote: "We shot 42 weddings last season with the same team. Ryzion made it feel like 20.",
    name: "Rohan Desai",
    role: "Cinematographer",
    avatar: "RD",
    tint: "from-neutral-800 to-black",
  },
  {
    quote:
      "Our wedding website felt like Apple designed it. My guests still bring it up months later.",
    name: "Priya Menon",
    role: "Bride · Udaipur '25",
    avatar: "PM",
    tint: "from-[#5B7FFF] to-black",
  },
];

export function Testimonials() {
  return (
    <section className="py-32 bg-[#f7f8fc] border-y border-black/5">
      <div className="mx-auto max-w-7xl px-6">
        <SectionEyebrow>Testimonials</SectionEyebrow>
        <SectionHeadline>
          Loved by the people who
          <br />
          <span className="italic font-serif font-normal">shape weddings.</span>
        </SectionHeadline>

        <div className="mt-16 grid md:grid-cols-2 lg:grid-cols-3 gap-4">
          {tData.map((t, i) => (
            <motion.figure
              key={t.name}
              initial={{ opacity: 0, y: 30 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, margin: "-80px" }}
              transition={{ delay: (i % 3) * 0.08, duration: 0.6 }}
              className={`rounded-3xl bg-white border border-black/10 p-7 flex flex-col ${
                i === 0 ? "lg:col-span-2 lg:row-span-1" : ""
              }`}
            >
              <div className="flex gap-0.5 text-[#5B7FFF]">
                {[...Array(5)].map((_, s) => (
                  <Star key={s} className="h-3.5 w-3.5 fill-current" />
                ))}
              </div>
              <blockquote
                className={`mt-4 leading-relaxed tracking-tight ${i === 0 ? "text-2xl sm:text-3xl" : "text-[16px]"} text-black/85`}
              >
                &ldquo;{t.quote}&rdquo;
              </blockquote>
              <figcaption className="mt-6 flex items-center gap-3">
                <div
                  className={`h-10 w-10 rounded-full bg-gradient-to-br ${t.tint} grid place-items-center text-white text-[12px] font-medium`}
                >
                  {t.avatar}
                </div>
                <div>
                  <div className="text-[13.5px] font-medium">{t.name}</div>
                  <div className="text-[12px] text-black/50">{t.role}</div>
                </div>
              </figcaption>
            </motion.figure>
          ))}
        </div>
      </div>
    </section>
  );
}

/* ---------- FAQ ---------- */
const faqs = [
  {
    q: "What exactly is Ryzion?",
    a: "Ryzion is the operating system for the wedding industry — one AI-powered platform that connects every business (studios, planners, venues, decorators, caterers, freelancers) and every couple in a single workspace.",
  },
  {
    q: "How is Ryzion different from a generic CRM?",
    a: "Generic CRMs weren't built for weddings. Ryzion understands shoots, timelines, guest lists, RSVPs, deliverables, seasons, and vendor networks. Every module is purpose-built for wedding businesses.",
  },
  {
    q: "Can I try it before paying?",
    a: "Yes. Free forever for couples. Every paid plan has a full 14-day trial with zero credit card required.",
  },
  {
    q: "Do I need to migrate my existing data?",
    a: "No. Our concierge team will import your leads, projects, invoices and clients from Excel, WhatsApp, Notion or any CRM — for free.",
  },
  {
    q: "Is my data secure?",
    a: "Bank-grade encryption, SOC 2 aligned infrastructure, role-based access, and 99.99% uptime. Your clients' data is safer with Ryzion than in a spreadsheet.",
  },
  {
    q: "Can I white-label Ryzion?",
    a: "Yes — the Enterprise plan includes full white-label, custom domain, and API access.",
  },
];

export function FAQ() {
  const [open, setOpen] = useState<number | null>(0);
  return (
    <section id="resources" className="py-32 bg-white">
      <div className="mx-auto max-w-4xl px-6">
        <SectionEyebrow>FAQ</SectionEyebrow>
        <SectionHeadline>
          Answers, before
          <br />
          <span className="italic font-serif font-normal">you ask.</span>
        </SectionHeadline>

        <div className="mt-16 rounded-3xl border border-black/10 divide-y divide-black/10 bg-white overflow-hidden">
          {faqs.map((f, i) => {
            const isOpen = open === i;
            return (
              <div key={f.q}>
                <button
                  onClick={() => setOpen(isOpen ? null : i)}
                  className="w-full flex items-center gap-6 px-6 py-5 text-left hover:bg-black/[0.02] transition-colors"
                >
                  <span className="flex-1 text-[16px] sm:text-[17px] font-medium tracking-tight">
                    {f.q}
                  </span>
                  <span className="grid h-8 w-8 place-items-center rounded-full border border-black/10 shrink-0">
                    {isOpen ? <Minus className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
                  </span>
                </button>
                <motion.div
                  initial={false}
                  animate={{ height: isOpen ? "auto" : 0, opacity: isOpen ? 1 : 0 }}
                  transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
                  className="overflow-hidden"
                >
                  <div className="px-6 pb-6 pr-16 text-[14.5px] leading-relaxed text-black/60">
                    {f.a}
                  </div>
                </motion.div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}

/* ---------- Final CTA ---------- */
export function FinalCTA() {
  return (
    <section className="relative py-40 bg-[#050505] text-white overflow-hidden">
      <div className="absolute inset-0 grid-lines-dark [mask-image:radial-gradient(ellipse_at_center,black,transparent_70%)]" />
      <motion.div
        className="absolute -top-40 left-1/2 -translate-x-1/2 h-[600px] w-[1000px] rounded-full bg-[radial-gradient(closest-side,rgba(91,127,255,0.35),transparent)]"
        animate={{ scale: [1, 1.1, 1] }}
        transition={{ duration: 8, repeat: Infinity }}
      />
      <motion.div
        className="absolute -bottom-40 left-1/2 -translate-x-1/2 h-[400px] w-[700px] rounded-full bg-[radial-gradient(closest-side,rgba(168,85,247,0.3),transparent)]"
        animate={{ scale: [1.1, 1, 1.1] }}
        transition={{ duration: 8, repeat: Infinity }}
      />

      <div className="relative mx-auto max-w-5xl px-6 text-center">
        <motion.h2
          initial={{ opacity: 0, y: 24 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          className="font-display text-5xl sm:text-7xl lg:text-[104px] font-semibold tracking-[-0.045em] leading-[0.95]"
        >
          Ready to transform
          <br />
          <span className="italic font-serif font-normal bg-gradient-to-r from-[#a5b8ff] via-white to-[#d4b8ff] bg-clip-text text-transparent">
            your wedding business?
          </span>
        </motion.h2>

        <motion.p
          initial={{ opacity: 0 }}
          whileInView={{ opacity: 1 }}
          viewport={{ once: true }}
          transition={{ delay: 0.2 }}
          className="mt-8 text-white/60 text-lg max-w-xl mx-auto"
        >
          Join the wedding businesses building the future — on Ryzion.
        </motion.p>

        <motion.div
          initial={{ opacity: 0, y: 12 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ delay: 0.3 }}
          className="mt-10 flex flex-wrap items-center justify-center gap-3"
        >
          <a
            href="/pricing"
            className="group relative inline-flex items-center gap-2 overflow-hidden rounded-full bg-white text-black px-7 py-3.5 text-[15px] font-medium shadow-[0_20px_50px_-10px_rgba(255,255,255,0.3)]"
          >
            Start Free
            <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
          </a>
          <a
            href="#demo"
            className="rounded-full border border-white/20 bg-white/5 backdrop-blur px-7 py-3.5 text-[15px] font-medium text-white hover:bg-white/10 transition-colors"
          >
            Book a Demo
          </a>
        </motion.div>

        <p className="mt-8 text-[12px] text-white/40">
          14-day free trial · No credit card · Cancel anytime
        </p>
      </div>
    </section>
  );
}

/* ---------- Footer ---------- */
export function Footer() {
  const cols = [
    {
      title: "Product",
      items: ["Platform", "AI", "Website Builder", "Gallery", "Client Portal", "Marketplace"],
    },
    { title: "Company", items: ["About", "Careers", "Press", "Contact", "Partners"] },
    { title: "Resources", items: ["Docs", "Blog", "Guides", "Changelog", "Status"] },
    { title: "Legal", items: ["Privacy", "Terms", "Security", "DPA"] },
  ];
  return (
    <footer className="bg-black text-white pt-24 pb-10">
      <div className="mx-auto max-w-7xl px-6">
        <div className="grid md:grid-cols-6 gap-10">
          <div className="md:col-span-2">
            <div className="flex items-center gap-2">
              <div className="relative h-8 w-8 rounded-lg bg-white grid place-items-center">
                <span className="text-black font-black text-sm">R</span>
              </div>
              <span className="text-[16px] font-semibold tracking-tight">RYZION</span>
            </div>
            <p className="mt-5 text-[14px] text-white/50 max-w-xs leading-relaxed">
              The Operating System for the Wedding Industry.
            </p>

            <form className="mt-6 flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-1.5 py-1.5 max-w-sm">
              <input
                type="email"
                placeholder="you@studio.com"
                className="flex-1 bg-transparent px-3 py-1.5 text-[13.5px] placeholder:text-white/30 outline-none"
              />
              <button
                type="button"
                className="rounded-full bg-white text-black px-4 py-1.5 text-[13px] font-medium hover:bg-white/90 transition-colors"
              >
                Subscribe
              </button>
            </form>
          </div>

          {cols.map((c) => (
            <div key={c.title}>
              <div className="text-[11px] uppercase tracking-widest text-white/40">{c.title}</div>
              <ul className="mt-4 space-y-2.5">
                {c.items.map((i) => (
                  <li key={i}>
                    <a
                      href="#"
                      className="text-[13.5px] text-white/70 hover:text-white transition-colors"
                    >
                      {i}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        <div className="mt-16 pt-8 border-t border-white/10 flex flex-wrap items-center justify-between gap-4">
          <div className="text-[12px] text-white/40">
            © {new Date().getFullYear()} Ryzion, Inc. All rights reserved.
          </div>
          <div className="flex items-center gap-4 text-[12px] text-white/50">
            <a href="#" className="hover:text-white">
              Twitter
            </a>
            <a href="#" className="hover:text-white">
              Instagram
            </a>
            <a href="#" className="hover:text-white">
              LinkedIn
            </a>
            <a href="#" className="hover:text-white">
              YouTube
            </a>
          </div>
        </div>
      </div>
    </footer>
  );
}

/* ---------- Scroll progress ---------- */
export function ScrollProgress() {
  return (
    <motion.div
      className="fixed top-0 left-0 right-0 h-[2px] bg-gradient-to-r from-[#5B7FFF] via-[#a855f7] to-[#5B7FFF] z-[60] origin-left"
      style={{ scaleX: 0 }}
      // set via useScroll below
      id="scroll-progress"
    />
  );
}
