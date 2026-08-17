import { motion, useScroll, useTransform } from "motion/react";
import { useRef } from "react";
import {
  Camera,
  ClipboardList,
  Sparkles as SparklesIcon,
  Building2,
  Palette,
  Video,
  Wand2,
  Disc3,
  Music,
  CakeSlice,
  Car,
  Flower2,
  Users2,
  ArrowRight,
  Brain,
  LayoutTemplate,
  Images,
  UserRound,
  Store,
  BarChart3,
  Zap,
  Sparkle,
  Calendar,
  MessageSquare,
  FileText,
  ShieldCheck,
  Check,
  Star,
  Plus,
  Mail,
  Heart,
} from "lucide-react";

/* ---------- Trusted ---------- */
export function Trusted() {
  const items = [
    ["Photography", Camera],
    ["Wedding Planner", ClipboardList],
    ["Decorator", Palette],
    ["Venue", Building2],
    ["Makeup", Wand2],
    ["Videography", Video],
    ["Catering", CakeSlice],
    ["Band", Music],
    ["DJ", Disc3],
    ["Transportation", Car],
    ["Florist", Flower2],
    ["Freelancer", Users2],
  ] as const;

  return (
    <section className="py-20 border-y border-black/5 bg-white">
      <div className="mx-auto max-w-7xl px-6">
        <p className="text-center text-[11px] uppercase tracking-[0.28em] text-black/40">
          Trusted by the entire wedding ecosystem
        </p>
        <div className="mt-8 relative overflow-hidden [mask-image:linear-gradient(to_right,transparent,black_10%,black_90%,transparent)]">
          <div className="flex gap-10 marquee w-max">
            {[...items, ...items].map(([label, Icon], i) => (
              <div
                key={i}
                className="flex items-center gap-2.5 text-black/50 shrink-0 whitespace-nowrap"
              >
                <Icon className="h-4 w-4" />
                <span className="text-[15px] font-medium tracking-tight">{label}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

/* ---------- Problem ---------- */
export function Problem() {
  const chaos = [
    "Excel",
    "WhatsApp",
    "Google Drive",
    "Notion",
    "Canva",
    "Email",
    "3 CRMs",
    "Paper",
    "Invoices",
    "SMS",
    "Dropbox",
    "Sticky Notes",
  ];
  return (
    <section id="platform" className="relative py-32">
      <div className="mx-auto max-w-7xl px-6">
        <SectionEyebrow>The Problem</SectionEyebrow>
        <SectionHeadline>
          Your business runs on <span className="italic font-serif font-normal">twelve tools</span>
          <br />
          that don&apos;t talk to each other.
        </SectionHeadline>

        <div className="mt-16 grid md:grid-cols-2 gap-6">
          <motion.div
            initial={{ opacity: 0, x: -30 }}
            whileInView={{ opacity: 1, x: 0 }}
            viewport={{ once: true, margin: "-100px" }}
            transition={{ duration: 0.7 }}
            className="relative rounded-3xl border border-black/10 bg-white p-8 min-h-[360px] overflow-hidden"
          >
            <div className="text-[11px] uppercase tracking-[0.2em] text-black/40">Before</div>
            <div className="mt-1 text-2xl font-semibold">Chaos</div>
            <div className="mt-8 flex flex-wrap gap-2">
              {chaos.map((c, i) => (
                <motion.span
                  key={c}
                  initial={{ opacity: 0, y: 10, rotate: 0 }}
                  whileInView={{
                    opacity: 1,
                    y: 0,
                    rotate: (i % 2 === 0 ? -1 : 1) * (2 + (i % 4)),
                  }}
                  viewport={{ once: true }}
                  transition={{ delay: i * 0.05, duration: 0.5 }}
                  className="rounded-lg border border-black/10 bg-white px-3 py-1.5 text-[13px] text-black/70 shadow-sm"
                >
                  {c}
                </motion.span>
              ))}
            </div>
            <div className="absolute -bottom-16 -right-16 h-56 w-56 rounded-full bg-red-500/5 blur-3xl" />
          </motion.div>

          <motion.div
            initial={{ opacity: 0, x: 30 }}
            whileInView={{ opacity: 1, x: 0 }}
            viewport={{ once: true, margin: "-100px" }}
            transition={{ duration: 0.7 }}
            className="relative rounded-3xl bg-black text-white p-8 min-h-[360px] overflow-hidden"
          >
            <div className="text-[11px] uppercase tracking-[0.2em] text-white/40">After</div>
            <div className="mt-1 text-2xl font-semibold">Ryzion OS</div>

            <div className="mt-8 rounded-2xl border border-white/10 bg-white/[0.03] backdrop-blur p-5">
              <div className="flex items-center gap-2 text-[12px] text-white/60">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                All systems connected
              </div>
              <div className="mt-3 grid grid-cols-4 gap-2">
                {[
                  "CRM",
                  "AI",
                  "Gallery",
                  "Staff",
                  "Website",
                  "Invoices",
                  "Portal",
                  "Analytics",
                ].map((m) => (
                  <div
                    key={m}
                    className="rounded-lg border border-white/10 bg-white/5 px-2 py-2 text-center text-[11px]"
                  >
                    {m}
                  </div>
                ))}
              </div>
              <div className="mt-4 flex items-center gap-2 text-[11px] text-white/60">
                <SparklesIcon className="h-3 w-3 text-[#9BA5F4]" /> One login. One workspace. One
                truth.
              </div>
            </div>
            <div className="absolute -top-24 -right-16 h-64 w-64 rounded-full bg-[#4A5BE0]/25 blur-3xl" />
          </motion.div>
        </div>
      </div>
    </section>
  );
}

/* ---------- Platform overview ---------- */
export function PlatformOverview() {
  const modules = [
    ["CRM", ClipboardList],
    ["Projects", LayoutTemplate],
    ["Staff", UserRound],
    ["AI", Brain],
    ["Gallery", Images],
    ["Invoices", FileText],
    ["Website", LayoutTemplate],
    ["Guests", Users2],
    ["Payments", ShieldCheck],
    ["Analytics", BarChart3],
  ] as const;

  return (
    <section id="solutions" className="relative py-32 bg-gradient-to-b from-white to-[#f7f8fc]">
      <div className="mx-auto max-w-7xl px-6">
        <SectionEyebrow>The Platform</SectionEyebrow>
        <SectionHeadline>
          Ten modules.
          <br />
          <span className="text-gradient-accent italic font-serif font-normal">
            One connected system.
          </span>
        </SectionHeadline>

        <div className="relative mt-20 mx-auto max-w-4xl aspect-square">
          {/* orbit rings */}
          <div className="absolute inset-0 rounded-full border border-black/5" />
          <div className="absolute inset-[10%] rounded-full border border-black/5" />
          <div className="absolute inset-[22%] rounded-full border border-black/5" />

          {/* center */}
          <motion.div
            initial={{ scale: 0.8, opacity: 0 }}
            whileInView={{ scale: 1, opacity: 1 }}
            viewport={{ once: true }}
            transition={{ duration: 0.6 }}
            className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 h-40 w-40 rounded-full bg-black text-white grid place-items-center shadow-[0_30px_60px_-15px_rgba(74,91,224,0.6)]"
          >
            <div className="text-center">
              <div className="text-[10px] uppercase tracking-[0.2em] text-white/50">Core</div>
              <div className="mt-1 text-xl font-semibold">Ryzion OS</div>
              <div className="mt-1 text-[10px] text-white/50">AI Engine</div>
            </div>
            <div className="absolute inset-0 rounded-full bg-gradient-to-tr from-[#4A5BE0]/40 via-transparent to-[#7F45DA]/40 blur-xl -z-10" />
          </motion.div>

          {modules.map(([name, Icon], i) => {
            const angle = (i / modules.length) * Math.PI * 2 - Math.PI / 2;
            const r = 42;
            const x = 50 + Math.cos(angle) * r;
            const y = 50 + Math.sin(angle) * r;
            return (
              <motion.div
                key={name}
                initial={{ opacity: 0, scale: 0.5 }}
                whileInView={{ opacity: 1, scale: 1 }}
                viewport={{ once: true }}
                transition={{ delay: 0.1 + i * 0.05, duration: 0.5 }}
                style={{ left: `${x}%`, top: `${y}%` }}
                className="absolute -translate-x-1/2 -translate-y-1/2"
              >
                <div className="group flex flex-col items-center gap-1.5">
                  <div className="grid h-14 w-14 place-items-center rounded-2xl border border-black/10 bg-white/80 backdrop-blur-xl shadow-[0_10px_30px_-10px_rgba(0,0,0,0.15)] group-hover:scale-110 transition-transform">
                    <Icon className="h-5 w-5" />
                  </div>
                  <span className="text-[12px] font-medium text-black/70">{name}</span>
                </div>
              </motion.div>
            );
          })}

          {/* connecting lines svg */}
          <svg className="absolute inset-0 h-full w-full -z-10" viewBox="0 0 100 100">
            {modules.map((_, i) => {
              const a = (i / modules.length) * Math.PI * 2 - Math.PI / 2;
              return (
                <line
                  key={i}
                  x1="50"
                  y1="50"
                  x2={50 + Math.cos(a) * 42}
                  y2={50 + Math.sin(a) * 42}
                  stroke="url(#g)"
                  strokeWidth="0.15"
                  strokeDasharray="0.5 0.8"
                />
              );
            })}
            <defs>
              <linearGradient id="g" x1="0" x2="1">
                <stop offset="0" stopColor="#4A5BE0" stopOpacity="0.6" />
                <stop offset="1" stopColor="#7F45DA" stopOpacity="0" />
              </linearGradient>
            </defs>
          </svg>
        </div>

        <p className="mt-8 text-center text-black/50 text-sm">
          Everything connected. Nothing scattered.
        </p>
      </div>
    </section>
  );
}

/* ---------- Industries ---------- */
export function Industries() {
  const items = [
    ["Photography Studio", "Manage shoots, teams, and deliverables end-to-end.", Camera],
    [
      "Wedding Planner",
      "Run every event, vendor and client from one command center.",
      ClipboardList,
    ],
    ["Venue", "Bookings, calendars, contracts and payments — automated.", Building2],
    ["Decorator", "Mood boards, quotes and on-site crews in perfect sync.", Palette],
    ["Videographer", "Deliver cinematic edits with client-approved timelines.", Video],
    ["Makeup Artist", "Bookings, trials and travel — beautifully organized.", Wand2],
    ["DJ & Band", "Set lists, tech riders, contracts, and payouts.", Music],
    ["Catering & Cake", "Menus, headcounts, allergens, and margins.", CakeSlice],
    ["Transportation", "Fleet, routes, drivers and guest logistics.", Car],
    ["Florist", "Design boards, sourcing, and delivery orchestration.", Flower2],
    ["Creative Agency", "Multiple weddings, one clear P&L.", SparklesIcon],
    ["Freelancer", "Look enterprise-grade from day one.", UserRound],
  ] as const;
  return (
    <section id="industries" className="py-32 bg-white">
      <div className="mx-auto max-w-7xl px-6">
        <SectionEyebrow>Built for every business</SectionEyebrow>
        <SectionHeadline>
          Whatever you run,
          <br />
          <span className="italic font-serif font-normal">Ryzion OS runs it.</span>
        </SectionHeadline>

        <div className="mt-16 grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {items.map(([title, desc, Icon], i) => (
            <motion.div
              key={title}
              initial={{ opacity: 0, y: 30 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, margin: "-80px" }}
              transition={{ duration: 0.5, delay: (i % 3) * 0.08 }}
              className="group relative overflow-hidden rounded-2xl border border-black/10 bg-white p-6 hover:border-black/30 transition-all hover:-translate-y-1 hover:shadow-[0_20px_40px_-15px_rgba(0,0,0,0.15)]"
            >
              <div className="grid h-10 w-10 place-items-center rounded-xl bg-black text-white">
                <Icon className="h-4.5 w-4.5" />
              </div>
              <div className="mt-5 text-[17px] font-semibold tracking-tight">{title}</div>
              <div className="mt-1.5 text-[13.5px] text-black/55 leading-relaxed">{desc}</div>
              <div className="mt-5 flex items-center gap-1 text-[12px] text-black/40 group-hover:text-[#4A5BE0] transition-colors">
                Explore <ArrowRight className="h-3.5 w-3.5" />
              </div>
              <div className="pointer-events-none absolute -top-16 -right-16 h-40 w-40 rounded-full bg-[#4A5BE0]/0 group-hover:bg-[#4A5BE0]/15 blur-3xl transition-all duration-500" />
            </motion.div>
          ))}
        </div>
      </div>
    </section>
  );
}

/* ---------- Feature sections (stacking cards) ---------- */
const featureSections = [
  {
    id: "crm",
    tag: "CRM",
    title: "Every lead. Every project. Every rupee.",
    desc: "A CRM designed for the way wedding businesses actually work. Pipelines, projects, contracts, invoices, calendar, tasks, attendance and payroll — all in one workspace.",
    bullets: [
      "Lead Pipeline",
      "Projects",
      "Contracts",
      "Invoices",
      "Calendar",
      "Attendance",
      "Payroll",
      "Analytics",
    ],
    tint: "from-[#4A5BE0]/10 to-transparent",
    Icon: BarChart3,
  },
  {
    id: "invitation",
    tag: "Digital Invitations",
    title: "A wedding website the whole family will share.",
    desc: "Launch a stunning digital invitation in minutes — separate bride & groom sites, premium themes, live RSVP, guest lists and your own custom link. No designer, no printing, no wait.",
    bullets: [
      "Bride & Groom Sites",
      "Premium Themes",
      "Live RSVP",
      "Guest Management",
      "Custom URL",
      "Template Marketplace",
    ],
    tint: "from-[#E68A9E]/12 to-transparent",
    Icon: Mail,
  },
  {
    id: "ai",
    tag: "AI",
    title: "An AI teammate for every wedding.",
    desc: "Generate captions, contracts, invoices, albums, timelines, budgets, hashtags, vendor picks, seating charts, speeches and invitations — trained on the wedding industry.",
    bullets: [
      "Captions",
      "Contracts",
      "Timelines",
      "Budgets",
      "Seating",
      "Speeches",
      "Invitations",
      "Vendors",
    ],
    tint: "from-[#7F45DA]/12 to-transparent",
    Icon: Brain,
  },
  {
    id: "website",
    tag: "Website Builder",
    title: "Ship a stunning website in an afternoon.",
    desc: "Drag-and-drop builder tuned for wedding websites, photography portfolios, venue microsites and business landing pages. Fast. Beautiful. On-brand.",
    bullets: [
      "Wedding Websites",
      "Portfolios",
      "Venue Sites",
      "Landing Pages",
      "Custom Domain",
      "SEO Ready",
    ],
    tint: "from-[#4A5BE0]/12 to-transparent",
    Icon: LayoutTemplate,
  },
  {
    id: "gallery",
    tag: "Gallery Delivery",
    title: "Delivery clients actually love.",
    desc: "Fullscreen galleries with AI face search, album selection, favorites, downloads, slideshows and password protection. Zero friction. Endless wow.",
    bullets: [
      "Albums",
      "AI Face Search",
      "Selection",
      "Favorites",
      "Downloads",
      "Password Protect",
    ],
    tint: "from-[#7F45DA]/10 to-transparent",
    Icon: Images,
  },
  {
    id: "portal",
    tag: "Client Portal",
    title: "The wedding, in the palm of their hand.",
    desc: "A luxurious client portal with countdown, timeline, payments, contracts, messages, guests, RSVP, gallery, invoices and their wedding website.",
    bullets: ["Countdown", "Timeline", "RSVP", "Payments", "Messages", "Guests", "Gallery"],
    tint: "from-[#4A5BE0]/12 to-transparent",
    Icon: Sparkle,
  },
  {
    id: "staff",
    tag: "Staff Portal",
    title: "Your team, aligned and accountable.",
    desc: "Attendance, payroll, tasks, projects, calendar, notifications, performance and a friendly leaderboard. Everything your crew needs to win.",
    bullets: ["Attendance", "Payroll", "Tasks", "Calendar", "Performance", "Leaderboard"],
    tint: "from-[#7F45DA]/10 to-transparent",
    Icon: UserRound,
  },
  {
    id: "marketplace",
    tag: "Marketplace",
    title: "The world's wedding network. Wired.",
    desc: "Discover and collaborate with venues, decorators, freelancers, bands, DJs, makeup artists, transportation and caterers — all inside Ryzion OS.",
    bullets: [
      "Venues",
      "Decorators",
      "Bands",
      "DJs",
      "Makeup",
      "Transport",
      "Cakes",
      "Freelancers",
    ],
    tint: "from-[#4A5BE0]/10 to-transparent",
    Icon: Store,
  },
];

export function Features() {
  return (
    <section id="modules" className="relative">
      {featureSections.map((f, i) => (
        <FeatureStack key={f.id} data={f} index={i} total={featureSections.length} />
      ))}
    </section>
  );
}

function FeatureStack({
  data,
  index,
  total,
}: {
  data: (typeof featureSections)[number];
  index: number;
  total: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({
    target: ref,
    offset: ["start start", "end start"],
  });
  const scale = useTransform(scrollYProgress, [0, 1], [1, 0.92]);
  const opacity = useTransform(scrollYProgress, [0, 0.7, 1], [1, 1, 0.6]);
  const Icon = data.Icon;

  return (
    <div ref={ref} id={data.id} className="relative h-[110vh]" style={{ zIndex: index + 1 }}>
      <div className="sticky top-0 h-screen flex items-center">
        <motion.div style={{ scale, opacity }} className="mx-auto max-w-7xl w-full px-6">
          <div className="relative overflow-hidden rounded-[32px] border border-black/10 bg-white shadow-[0_40px_80px_-30px_rgba(0,0,0,0.15)]">
            <div
              className={`absolute inset-0 bg-gradient-to-br ${data.tint} pointer-events-none`}
            />
            <div className="absolute top-0 right-0 h-64 w-64 bg-gradient-to-br from-[#4A5BE0]/20 to-transparent blur-3xl" />

            <div className="relative grid lg:grid-cols-2 gap-10 p-8 sm:p-12 lg:p-16 min-h-[560px]">
              <div className="flex flex-col justify-center">
                <div className="flex items-center gap-2 text-[11px] uppercase tracking-[0.22em] text-black/50">
                  <span className="font-mono">{String(index + 1).padStart(2, "0")}</span>
                  <span className="h-px w-8 bg-black/20" />
                  <span>{data.tag}</span>
                  <span className="text-black/30">
                    · {index + 1} / {total}
                  </span>
                </div>
                <h3 className="mt-4 text-4xl sm:text-5xl lg:text-[56px] font-semibold tracking-[-0.035em] leading-[1.02]">
                  {data.title}
                </h3>
                <p className="mt-5 text-[16px] sm:text-[17px] leading-relaxed text-black/60 max-w-lg">
                  {data.desc}
                </p>
                <div className="mt-7 flex flex-wrap gap-1.5">
                  {data.bullets.map((b) => (
                    <span
                      key={b}
                      className="inline-flex items-center gap-1.5 rounded-full border border-black/10 bg-white/70 backdrop-blur px-3 py-1 text-[12px] text-black/70"
                    >
                      <Check className="h-3 w-3" /> {b}
                    </span>
                  ))}
                </div>
                <div className="mt-8">
                  <a
                    href="/pricing"
                    className="inline-flex items-center gap-1.5 text-[14px] font-medium text-black hover:text-[#4A5BE0] transition-colors"
                  >
                    Explore {data.tag} <ArrowRight className="h-4 w-4" />
                  </a>
                </div>
              </div>

              <div className="relative min-h-[360px]">
                <FeatureVisual id={data.id} Icon={Icon} />
              </div>
            </div>
          </div>
        </motion.div>
      </div>
    </div>
  );
}

function FeatureVisual({ id, Icon }: { id: string; Icon: React.ElementType }) {
  if (id === "invitation") {
    return (
      <div className="absolute inset-0 grid place-items-center p-4">
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ duration: 0.5 }}
          className="w-full max-w-[300px] rounded-[24px] border border-[#E68A9E]/30 bg-gradient-to-b from-white to-[#FFF5F6] p-6 text-center shadow-[0_30px_60px_-25px_rgba(230,138,158,0.5)]"
        >
          <div className="mx-auto mb-4 grid h-11 w-11 place-items-center rounded-full bg-gradient-to-br from-[#E68A9E] to-[#D4AF37] text-white">
            <Heart className="h-5 w-5 fill-white/30" />
          </div>
          <div className="text-[10px] uppercase tracking-[0.3em] text-black/40">
            Together with their families
          </div>
          <div className="mt-2 font-serif text-3xl tracking-tight text-black/80">
            Aarav &amp; Sneha
          </div>
          <div className="mt-1 text-[12px] text-black/50">December 12, 2026 · Udaipur</div>
          <div className="my-4 flex items-center justify-center gap-2 text-[#D4AF37]">
            <span className="h-px w-8 bg-current/40" />
            <Sparkle className="h-3 w-3 fill-current" />
            <span className="h-px w-8 bg-current/40" />
          </div>
          <div className="flex items-center justify-center gap-2">
            <span className="rounded-full bg-[#E68A9E] px-4 py-1.5 text-[11px] font-semibold text-white shadow">
              RSVP
            </span>
            <span className="rounded-full border border-black/10 bg-white px-4 py-1.5 text-[11px] font-medium text-black/60">
              View Details
            </span>
          </div>
          <div className="mt-4 flex items-center justify-center gap-1.5 text-[10px] text-black/40">
            <Users2 className="h-3 w-3" /> 214 guests · 168 confirmed
          </div>
        </motion.div>
      </div>
    );
  }
  if (id === "crm") {
    return (
      <div className="absolute inset-0 grid grid-cols-6 grid-rows-6 gap-2">
        <div className="col-span-6 row-span-2 rounded-2xl border border-black/10 bg-white p-4">
          <div className="text-[11px] text-black/50">Pipeline</div>
          <div className="mt-3 flex items-end gap-2 h-16">
            {[40, 65, 55, 80, 70, 90, 75, 95, 82, 100].map((h, i) => (
              <motion.div
                key={i}
                initial={{ height: 0 }}
                whileInView={{ height: `${h}%` }}
                viewport={{ once: true }}
                transition={{ delay: i * 0.05, duration: 0.6 }}
                className="flex-1 rounded-md bg-gradient-to-t from-black to-[#4A5BE0]"
              />
            ))}
          </div>
        </div>
        {["New", "Booked", "Delivered", "Paid"].map((s, i) => (
          <div
            key={s}
            className="col-span-3 row-span-2 rounded-2xl border border-black/10 bg-white p-4"
          >
            <div className="text-[10px] uppercase tracking-wider text-black/40">{s}</div>
            <div className="mt-1 text-2xl font-semibold">{[24, 18, 41, 62][i]}</div>
            <div className="mt-2 h-1.5 rounded-full bg-black/5 overflow-hidden">
              <motion.div
                initial={{ width: 0 }}
                whileInView={{ width: `${[40, 55, 70, 90][i]}%` }}
                viewport={{ once: true }}
                transition={{ duration: 1 }}
                className="h-full bg-gradient-to-r from-[#4A5BE0] to-[#7F45DA]"
              />
            </div>
          </div>
        ))}
      </div>
    );
  }
  if (id === "ai") {
    return (
      <div className="absolute inset-0 flex items-center justify-center">
        <div className="w-full max-w-md rounded-3xl bg-black text-white p-6 shadow-2xl float-y">
          <div className="flex items-center gap-2 text-[12px] text-white/60">
            <SparklesIcon className="h-3.5 w-3.5 text-[#9BA5F4]" /> Ryzion AI
          </div>
          <div className="mt-4 space-y-2">
            {[
              "Write a 3-day timeline for Rhea × Kabir…",
              "Draft an invoice — ₹2,45,000 net-15…",
              "Suggest 5 florists in Udaipur under ₹80k…",
            ].map((t) => (
              <motion.div
                key={t}
                initial={{ opacity: 0, x: -10 }}
                whileInView={{ opacity: 1, x: 0 }}
                viewport={{ once: true }}
                className="rounded-xl bg-white/5 border border-white/10 px-3 py-2.5 text-[13px]"
              >
                {t}
              </motion.div>
            ))}
          </div>
          <div className="mt-4 flex items-center gap-2 rounded-xl bg-white/5 border border-white/10 px-3 py-2.5">
            <div className="flex gap-1">
              {[0, 1, 2].map((i) => (
                <motion.span
                  key={i}
                  className="h-1.5 w-1.5 rounded-full bg-white/60"
                  animate={{ opacity: [0.3, 1, 0.3] }}
                  transition={{ duration: 1.2, repeat: Infinity, delay: i * 0.2 }}
                />
              ))}
            </div>
            <span className="text-[12px] text-white/50">Generating…</span>
          </div>
        </div>
      </div>
    );
  }
  if (id === "gallery") {
    return (
      <div className="absolute inset-0 grid grid-cols-4 grid-rows-4 gap-2">
        {Array.from({ length: 16 }).map((_, i) => (
          <motion.div
            key={i}
            initial={{ opacity: 0, scale: 0.9 }}
            whileInView={{ opacity: 1, scale: 1 }}
            viewport={{ once: true }}
            transition={{ delay: i * 0.03 }}
            className={`rounded-lg bg-gradient-to-br ${
              [
                "from-neutral-800 to-neutral-600",
                "from-[#4A5BE0]/40 to-[#7F45DA]/40",
                "from-neutral-200 to-neutral-400",
                "from-black to-neutral-700",
              ][i % 4]
            } ${i === 5 || i === 10 ? "row-span-2 col-span-2" : ""}`}
          />
        ))}
      </div>
    );
  }
  if (id === "website") {
    return (
      <div className="absolute inset-0 rounded-2xl border border-black/10 bg-white overflow-hidden">
        <div className="flex items-center gap-1 border-b border-black/5 px-3 py-2">
          <span className="h-2 w-2 rounded-full bg-black/15" />
          <span className="h-2 w-2 rounded-full bg-black/15" />
          <span className="h-2 w-2 rounded-full bg-black/15" />
          <span className="ml-3 text-[10px] font-mono text-black/40">priya-rohan.love</span>
        </div>
        <div className="p-6">
          <div className="text-center">
            <div className="text-[10px] tracking-[0.3em] text-black/40 uppercase">
              Save the date
            </div>
            <div className="mt-2 font-serif italic text-3xl">Priya &amp; Rohan</div>
            <div className="mt-1 text-[12px] text-black/50">14 Feb 2026 · Udaipur</div>
          </div>
          <div className="mt-5 grid grid-cols-3 gap-1.5">
            {Array.from({ length: 6 }).map((_, i) => (
              <div
                key={i}
                className="aspect-[3/4] rounded-md bg-gradient-to-br from-neutral-200 to-neutral-400"
              />
            ))}
          </div>
          <div className="mt-4 mx-auto w-fit rounded-full bg-black text-white text-[11px] px-4 py-1.5">
            RSVP
          </div>
        </div>
      </div>
    );
  }
  if (id === "portal") {
    return (
      <div className="absolute inset-0 flex items-center justify-center">
        <div className="w-full max-w-sm rounded-[28px] bg-gradient-to-br from-black to-neutral-800 text-white p-6 shadow-2xl">
          <div className="text-[11px] text-white/50">Your wedding · Priya &amp; Rohan</div>
          <div className="mt-2 text-[56px] font-semibold leading-none tracking-tight">
            72<span className="text-2xl text-white/50 ml-2">days</span>
          </div>
          <div className="mt-6 space-y-2">
            {(
              [
                [Calendar, "Sangeet · Sat"],
                [MessageSquare, "3 new messages"],
                [FileText, "Final invoice ready"],
              ] as const
            ).map(([Ico, l], i) => (
              <div
                key={i}
                className="flex items-center gap-3 rounded-xl bg-white/5 border border-white/10 px-3 py-2.5 text-[13px]"
              >
                <Ico className="h-4 w-4 text-[#9BA5F4]" />
                {l}
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }
  if (id === "staff") {
    return (
      <div className="absolute inset-0 rounded-2xl border border-black/10 bg-white p-5">
        <div className="text-[11px] uppercase tracking-widest text-black/40">Team Leaderboard</div>
        <div className="mt-4 space-y-2">
          {[
            ["Aditi K.", "Photographer", 96],
            ["Vikram S.", "Planner", 91],
            ["Neha R.", "Editor", 88],
            ["Rohan D.", "Lead", 82],
            ["Ishaan P.", "Assistant", 74],
          ].map(([n, r, v], i) => (
            <div key={n as string} className="flex items-center gap-3">
              <div className="grid h-8 w-8 place-items-center rounded-full bg-black text-white text-[11px] font-medium">
                #{i + 1}
              </div>
              <div className="flex-1">
                <div className="text-[13px] font-medium">{n}</div>
                <div className="text-[11px] text-black/40">{r}</div>
              </div>
              <div className="w-32 h-1.5 rounded-full bg-black/5 overflow-hidden">
                <motion.div
                  initial={{ width: 0 }}
                  whileInView={{ width: `${v}%` }}
                  viewport={{ once: true }}
                  transition={{ duration: 1, delay: i * 0.1 }}
                  className="h-full bg-gradient-to-r from-black to-[#4A5BE0]"
                />
              </div>
              <div className="w-8 text-right text-[12px] font-mono text-black/60">{v}</div>
            </div>
          ))}
        </div>
      </div>
    );
  }
  if (id === "marketplace") {
    return (
      <div className="absolute inset-0 grid grid-cols-3 grid-rows-3 gap-2">
        {[
          "Taj Falaknuma",
          "Zorawar Decor",
          "Rhythm Band",
          "DJ Nyx",
          "Blush Beauty",
          "Skyline Cars",
          "La Patisserie",
          "Bloom Florist",
          "Frame Studio",
        ].map((v, i) => (
          <motion.div
            key={v}
            initial={{ opacity: 0, y: 12 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ delay: i * 0.05 }}
            className="rounded-xl border border-black/10 bg-white p-3 flex flex-col justify-between"
          >
            <div className="h-8 w-8 rounded-lg bg-gradient-to-br from-[#4A5BE0] to-[#7F45DA]" />
            <div>
              <div className="text-[12px] font-medium truncate">{v}</div>
              <div className="text-[10px] text-black/40 flex items-center gap-1">
                <Star className="h-2.5 w-2.5 fill-current" /> 4.{9 - (i % 3)}
              </div>
            </div>
          </motion.div>
        ))}
      </div>
    );
  }
  return (
    <div className="absolute inset-0 grid place-items-center">
      <Icon className="h-32 w-32 text-black/10" />
    </div>
  );
}

/* ---------- Integrations ---------- */
export function Integrations() {
  const items = [
    "Google Calendar",
    "WhatsApp",
    "Google Drive",
    "Cloudinary",
    "Zoom",
    "Stripe",
    "Razorpay",
    "Email",
  ];
  return (
    <section className="py-32 bg-white border-t border-black/5">
      <div className="mx-auto max-w-7xl px-6 text-center">
        <SectionEyebrow>Integrations</SectionEyebrow>
        <SectionHeadline center>
          Plays nicely with
          <br />
          <span className="italic font-serif font-normal">everything you already use.</span>
        </SectionHeadline>
        <div className="mt-14 grid grid-cols-2 sm:grid-cols-4 gap-3 max-w-4xl mx-auto">
          {items.map((n, i) => (
            <motion.div
              key={n}
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ delay: i * 0.05 }}
              className="rounded-2xl border border-black/10 bg-white/60 backdrop-blur px-5 py-6 hover:shadow-lg hover:-translate-y-0.5 transition-all"
            >
              <div className="mx-auto h-10 w-10 rounded-xl bg-gradient-to-br from-black to-neutral-700 grid place-items-center">
                <Zap className="h-4 w-4 text-white" />
              </div>
              <div className="mt-3 text-[13px] font-medium">{n}</div>
            </motion.div>
          ))}
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ delay: 0.4 }}
            className="rounded-2xl border border-dashed border-black/20 px-5 py-6 text-black/50"
          >
            <div className="mx-auto h-10 w-10 rounded-xl border border-black/10 grid place-items-center">
              <Plus className="h-4 w-4" />
            </div>
            <div className="mt-3 text-[13px] font-medium">More soon</div>
          </motion.div>
        </div>
      </div>
    </section>
  );
}

/* ---------- Helpers ---------- */
export function SectionEyebrow({ children }: { children: React.ReactNode }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true }}
      className="text-center text-[11px] uppercase tracking-[0.28em] text-black/40"
    >
      {children}
    </motion.div>
  );
}

export function SectionHeadline({
  children,
  center = true,
}: {
  children: React.ReactNode;
  center?: boolean;
}) {
  return (
    <motion.h2
      initial={{ opacity: 0, y: 20 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "-80px" }}
      transition={{ duration: 0.7 }}
      className={`mt-4 ${center ? "text-center" : ""} font-display text-4xl sm:text-6xl lg:text-[80px] font-semibold tracking-[-0.04em] leading-[0.98]`}
    >
      {children}
    </motion.h2>
  );
}
