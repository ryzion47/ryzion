import { motion } from "motion/react";
import { useState, useEffect, useMemo } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Check, Plus, Minus, Star, ArrowRight } from "lucide-react";
import { SectionEyebrow, SectionHeadline } from "./sections";
import { RyzionLogo } from "@/components/brand/logo";
import { getContactEmail } from "@/lib/env";
import { getPublicPricingData } from "@/lib/platform-admin.functions";
import { resolvePromotion, type Promotion } from "@/lib/promotion";

// Only the fields the teaser reads from the public pricing payload. The /pricing page
// types the same response as `any`; the teaser needs just these to resolve the yearly %.
type PublicPricing = {
  offer?: { countdown_end_at?: string | null; active?: boolean };
  offerLive?: boolean;
  promotions?: Promotion[];
};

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
    // Was ["Performance", "99.98%", "uptime"]. Every other tile here is a
    // customer's own number in a sample dashboard; that one read as a platform
    // promise, and the Terms now state plainly that no uptime SLA is offered.
    // Marketing that outruns the contract is the thing to avoid.
    ["Invoices", "₹8.4L", "outstanding"],
  ] as const;

  return (
    <section className="py-32 bg-[#050505] text-white relative overflow-hidden">
      <div className="absolute inset-0 grid-lines-dark opacity-50 [mask-image:radial-gradient(ellipse_at_center,black_20%,transparent_75%)]" />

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
          See the whole business
          <br />
          at a glance.
        </motion.h2>
        <p className="mt-5 text-center text-[13px] text-white/40">
          A sample workspace — figures are illustrative, not platform or customer totals.
        </p>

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
              <div className="mt-1 text-[12px] text-[#9BA5F4]">{d}</div>
            </motion.div>
          ))}
        </div>
      </div>
    </section>
  );
}

/* ---------- Pricing ---------- */
export function Pricing() {
  // The yearly discount the campaign actually applies — resolved from the same public
  // pricing payload and resolvePromotion() that /pricing uses, so the teaser never quotes
  // a different number. 20% standard; 25% while the founder campaign is live. Defaults to
  // 20 until the payload lands (the conservative, in-the-customer's-favour direction).
  const fetchPricingFn = useServerFn(getPublicPricingData);
  const [dbPricing, setDbPricing] = useState<PublicPricing | null>(null);
  useEffect(() => {
    fetchPricingFn()
      .then((d) => setDbPricing(d as unknown as PublicPricing))
      .catch(() => {});
  }, [fetchPricingFn]);

  const annualDiscountPct = useMemo(() => {
    const endAt = dbPricing?.offer?.countdown_end_at;
    const offerExpired = endAt ? Date.now() > new Date(endAt).getTime() : false;
    const isOfferLive = dbPricing
      ? dbPricing.offerLive !== undefined
        ? dbPricing.offerLive && !offerExpired
        : dbPricing.offer?.active !== false && !offerExpired
      : false;
    const promos = dbPricing?.promotions?.length ? dbPricing.promotions : undefined;
    try {
      return (
        resolvePromotion("studio", "yearly", {}, isOfferLive, promos).annualDiscountApplied || 20
      );
    } catch {
      return 20;
    }
  }, [dbPricing]);

  return (
    <section id="pricing" className="py-32 bg-white relative overflow-hidden">
      {/* Background decoration */}
      <div className="absolute inset-0 grid-lines opacity-40 [mask-image:radial-gradient(ellipse_at_center,black_20%,transparent_75%)]" />
      <div className="mx-auto max-w-7xl px-6 relative">
        <SectionEyebrow>Pricing</SectionEyebrow>
        <SectionHeadline>
          Start free.
          <br />
          Pay for what you use.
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
                Best for single events, photography portfolios, or event websites. Simple
                pay-per-event pricing with no monthly subscription.
              </p>
              <div className="mt-6 flex items-baseline gap-2">
                <span className="text-sm text-black/50 font-medium">Starting at</span>
                <span className="text-3xl font-bold tracking-tight">₹399</span>
                <span className="text-xs text-black/55 uppercase tracking-wider">one-time</span>
              </div>
              <ul className="mt-8 space-y-3 text-sm text-black/70">
                <li className="flex items-center gap-2.5">
                  <Check className="h-4 w-4 text-[#4A5BE0] shrink-0" />
                  <span>1 Event Website + RSVP</span>
                </li>
                <li className="flex items-center gap-2.5">
                  <Check className="h-4 w-4 text-[#4A5BE0] shrink-0" />
                  <span>Guest & QR Check-in Management</span>
                </li>
                <li className="flex items-center gap-2.5">
                  <Check className="h-4 w-4 text-[#4A5BE0] shrink-0" />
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
          <div className="rounded-3xl border border-white/10 bg-black text-white p-8 md:p-10 flex flex-col justify-between relative overflow-hidden shadow-[0_24px_60px_-35px_rgba(0,0,0,0.5)]">
            <div>
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-[#4A5BE0] to-[#7F45DA] px-3 py-1 text-xs font-semibold text-white">
                  For Businesses
                </span>
                <span className="text-xs font-medium text-purple-300">
                  Save {annualDiscountPct}% Yearly
                </span>
              </div>
              <h3 className="mt-4 text-2xl font-semibold">Creative & Agency Suite</h3>
              <p className="mt-3 text-white/70 text-sm leading-relaxed">
                Complete Event Operating System. Built for wedding planners, event planners,
                photography studios, videographers, decorators, agencies, freelancers and event
                companies.
              </p>
              <div className="mt-6 flex items-baseline gap-2">
                <span className="text-sm text-white/50 font-medium">Starting at</span>
                <span className="text-3xl font-bold tracking-tight">₹499</span>
                <span className="text-xs text-white/60 uppercase tracking-wider">/ month</span>
              </div>
              <ul className="mt-8 space-y-3 text-sm text-white/80">
                <li className="flex items-center gap-2.5">
                  <Check className="h-4 w-4 text-[#9BA5F4] shrink-0" />
                  <span>Team CRM, Invoices & Workspace Tasks</span>
                </li>
                <li className="flex items-center gap-2.5">
                  <Check className="h-4 w-4 text-[#9BA5F4] shrink-0" />
                  <span>Client & Staff Portals with Priority Support</span>
                </li>
                <li className="flex items-center gap-2.5">
                  <Check className="h-4 w-4 text-[#9BA5F4] shrink-0" />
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
      "Ryzion OS replaced seven tools in a weekend. Our studio ships faster, invoices sooner, and our clients think we're a billion-dollar brand.",
    name: "Aditi Kapoor",
    role: "Founder, Kapoor Studios",
    avatar: "AK",
    tint: "from-[#4A5BE0] to-[#7F45DA]",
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
    tint: "from-[#7F45DA] to-[#4A5BE0]",
  },
  {
    quote: "We shot 42 weddings last season with the same team. Ryzion OS made it feel like 20.",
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
    tint: "from-[#4A5BE0] to-black",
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
              <div className="flex gap-0.5 text-[#4A5BE0]">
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
    q: "What exactly is Ryzion OS?",
    a: "Ryzion OS is the event business operating system — one AI-powered platform that connects event planners, photography studios, videographers, decorators, creative agencies, freelancers, and clients in a single workspace.",
  },
  {
    q: "How is Ryzion OS different from a generic CRM?",
    a: "Generic CRMs weren't built for creative and event businesses. Ryzion OS understands shoots, timelines, guest lists, RSVPs, deliverables, seasons, and vendor networks. Every module is purpose-built for the event industry.",
  },
  {
    q: "Is there a free tier or trial?",
    a: "Yes. Free forever for couples and event guests. Paid business plans include a risk-free 30-day money-back guarantee, allowing you to cancel anytime.",
  },
  {
    q: "Do I need to migrate my existing data?",
    a: "You add your leads, projects and clients directly in Ryzion OS. A bulk import from spreadsheets or another CRM isn't available yet — it's on our roadmap.",
  },
  {
    q: "Is my data secure?",
    // Was: "Bank-grade encryption, SOC 2 aligned infrastructure … 99.99% uptime."
    // No SOC 2 audit has been carried out, and no uptime SLA is offered, so both
    // claims are gone rather than softened. The Terms and the security page say
    // the same thing; marketing that promises more than the contract is the
    // problem worth avoiding, not the wording.
    a: "Encrypted in transit and at rest, role-based access enforced server-side, and private media served through short-lived signed links rather than public URLs. Our security page sets out exactly what we do and what we have not been audited for.",
  },
  {
    q: "Can I white-label Ryzion OS?",
    a: "Yes — white-label branding and a custom domain are available on our higher plans. A developer API is on the roadmap.",
  },
];

export function FAQ() {
  const [open, setOpen] = useState<number | null>(0);
  return (
    <section id="resources" className="py-32 bg-white">
      <div className="mx-auto max-w-4xl px-6">
        <SectionEyebrow>FAQ</SectionEyebrow>
        <SectionHeadline>
          Questions,
          <br />
          answered.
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

      <div className="relative mx-auto max-w-5xl px-6 text-center">
        <motion.h2
          initial={{ opacity: 0, y: 24 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          className="font-display text-5xl sm:text-7xl lg:text-[104px] font-semibold tracking-[-0.045em] leading-[0.95]"
        >
          Run your event business
          <br />
          in one place.
        </motion.h2>

        <motion.p
          initial={{ opacity: 0 }}
          whileInView={{ opacity: 1 }}
          viewport={{ once: true }}
          transition={{ delay: 0.2 }}
          className="mt-8 text-white/60 text-lg max-w-xl mx-auto"
        >
          Join the event businesses building the future — on Ryzion OS.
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
          {/* Same dead #demo anchor as the hero — see the note there. */}
          <a
            href={`mailto:${getContactEmail()}?subject=Demo%20request`}
            className="rounded-full border border-white/20 bg-white/5 backdrop-blur px-7 py-3.5 text-[15px] font-medium text-white hover:bg-white/10 transition-colors"
          >
            Book a Demo
          </a>
        </motion.div>

        <p className="mt-8 text-[12px] text-white/40">
          Risk-free 30-day money-back guarantee · No credit card required to explore · Cancel
          anytime
        </p>
      </div>
    </section>
  );
}

/* ---------- Footer ---------- */

/* ---------- About / data-use disclosure ---------- */

/**
 * Plain-language statement of what the product is and what Google data it asks
 * for. Not marketing — Google's OAuth homepage requirements ask the homepage to
 * "explain with transparency the purpose for which your app requests user data",
 * and branding verification failed on exactly that. The rest of this page
 * describes the product well enough; nothing on it mentioned sign-in or scopes.
 *
 * Keep this accurate rather than reassuring. It must match the scopes actually
 * requested (email, profile, openid — signInWithOAuth passes no `scopes` option)
 * and the wording in /privacy. If the scopes change, this changes with them.
 */
export function AboutAndDataUse() {
  return (
    <section id="about" className="border-t border-black/10 bg-white py-20">
      <div className="mx-auto grid max-w-5xl gap-10 px-6 md:grid-cols-2">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight">About Ryzion OS</h2>
          <p className="mt-4 text-[15px] leading-relaxed text-black/65">
            Ryzion OS is an operating system for event businesses — photography studios, wedding and
            event planners, venues, decorators and caterers. It brings client records, projects,
            quotes, invoices, payments, photo galleries, guest lists and event websites into a
            single workspace, so a studio can run its whole operation without stitching together a
            CRM, a spreadsheet and a file-sharing account.
          </p>
        </div>
        {/* "Signing in with Google" card hidden on the homepage per request. The Google
            data-use disclosure still lives in the Privacy Policy (/privacy), which is where
            Google's OAuth verification requires it — re-enable by uncommenting this block.
        <div>
          <h2 className="text-2xl font-semibold tracking-tight">Signing in with Google</h2>
          <p className="mt-4 text-[15px] leading-relaxed text-black/65">
            If you choose to sign in with Google, Ryzion OS receives your name, email address and
            profile picture — nothing else. We use them to create your account, to sign you in, and
            to show your teammates who you are inside a shared workspace. We do not use Google user
            data for advertising, and we do not sell it or share it with anyone for their own
            purposes.
          </p>
          <p className="mt-4 text-[15px] leading-relaxed text-black/65">
            Our{" "}
            <a href="/privacy" className="text-[#4A5BE0] underline underline-offset-2">
              Privacy Policy
            </a>{" "}
            sets out how we handle every category of data, and our{" "}
            <a href="/security" className="text-[#4A5BE0] underline underline-offset-2">
              security overview
            </a>{" "}
            describes the controls protecting it.
          </p>
        </div>
        */}
      </div>
    </section>
  );
}

/**
 * Social accounts. Fill in a URL and the link appears; leave it empty and it is
 * omitted rather than rendered as a dead "#".
 */
const SOCIALS: { label: string; href: string }[] = [
  { label: "Twitter", href: "" },
  { label: "Instagram", href: "" },
  { label: "LinkedIn", href: "" },
  { label: "YouTube", href: "" },
];

export function Footer() {
  // Every entry here goes somewhere real. Careers, Press, Blog, Changelog,
  // Partners and About were listed before but pointed at "#" — on a launch page a
  // link that does nothing costs more trust than an absent one, so they are out
  // until there is a page behind them.
  const cols: { title: string; items: { label: string; href: string }[] }[] = [
    {
      title: "Product",
      items: [
        { label: "Platform", href: "/#platform" },
        { label: "Solutions", href: "/#solutions" },
        { label: "Industries", href: "/#industries" },
        { label: "Pricing", href: "/pricing" },
      ],
    },
    {
      title: "Resources",
      items: [
        { label: "FAQ", href: "/#resources" },
        { label: "System status", href: "/status" },
        { label: "Contact us", href: `mailto:${getContactEmail()}` },
      ],
    },
    {
      title: "Legal",
      items: [
        { label: "Privacy Notice", href: "/privacy" },
        { label: "Your data rights", href: "/data-request" },
        { label: "Terms", href: "/terms" },
        { label: "Refunds & Cancellation", href: "/refunds" },
        { label: "Contact us", href: "/contact" },
        { label: "Security", href: "/security" },
        { label: "DPA", href: "/dpa" },
      ],
    },
  ];
  return (
    <footer className="bg-black text-white pt-24 pb-10">
      <div className="mx-auto max-w-7xl px-6">
        <div className="grid md:grid-cols-5 gap-10">
          <div className="md:col-span-2">
            <RyzionLogo size={42} tone="dark" className="text-white" />
            <p className="mt-5 text-[14px] text-white/50 max-w-xs leading-relaxed">
              The Operating System for the Event Industry.
            </p>

            {/* Opens the visitor's mail client addressed to the team — a real action,
                not a dead control. Wire it to a list backend when one exists. */}
            <form
              className="mt-6 flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-1.5 py-1.5 max-w-sm"
              onSubmit={(e) => {
                e.preventDefault();
                const email = new FormData(e.currentTarget).get("email")?.toString().trim();
                const body = email
                  ? `&body=${encodeURIComponent(`Please add ${email} to your updates list.`)}`
                  : "";
                window.location.href = `mailto:${getContactEmail()}?subject=${encodeURIComponent(
                  "Subscribe to Ryzion OS updates",
                )}${body}`;
              }}
            >
              <input
                type="email"
                name="email"
                placeholder="you@studio.com"
                className="flex-1 bg-transparent px-3 py-1.5 text-[13.5px] placeholder:text-white/30 outline-none"
              />
              <button
                type="submit"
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
                  <li key={i.label}>
                    <a
                      href={i.href}
                      className="text-[13.5px] text-white/70 hover:text-white transition-colors"
                    >
                      {i.label}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        {/* DPDP s.13 requires the grievance route to be "readily available". A link
            buried in a policy page is not that, so the contact itself — not just a
            pointer to it — is published on every page the footer appears on. */}
        <div className="mt-14 rounded-xl border border-white/10 bg-white/[0.03] px-5 py-4">
          <div className="text-[11px] uppercase tracking-widest text-white/40">
            Grievance Officer · DPDP Act, 2023
          </div>
          <p className="mt-2 text-[13px] leading-relaxed text-white/60">
            Data protection queries and complaints:{" "}
            <a
              href={`mailto:${getContactEmail()}`}
              className="text-white/80 underline underline-offset-2 hover:text-white"
            >
              {getContactEmail()}
            </a>
            . To see, correct or erase your data, or withdraw a consent, use the{" "}
            <a
              href="/data-request"
              className="text-white/80 underline underline-offset-2 hover:text-white"
            >
              data rights form
            </a>
            . Unresolved grievances may be escalated to the Data Protection Board of India.
          </p>
        </div>

        <div className="mt-10 pt-8 border-t border-white/10 flex flex-wrap items-center justify-between gap-4">
          <div className="text-[12px] text-white/40">
            {/* No "Inc." — there is no incorporated entity, and claiming one on a
                site that takes payments is not a cosmetic detail. */}
            © {new Date().getFullYear()} Ryzion OS. All rights reserved.
          </div>
          <div className="flex items-center gap-4 text-[12px] text-white/50">
            {SOCIALS.filter((s) => s.href).map((s) => (
              <a
                key={s.label}
                href={s.href}
                target="_blank"
                rel="noreferrer noopener"
                className="hover:text-white"
              >
                {s.label}
              </a>
            ))}
          </div>
        </div>
      </div>
    </footer>
  );
}
