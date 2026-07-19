// Section catalog + renderers for the wedding website builder.
// Modeled on the eternal-invite reference (asha-weds-rohan) — cream canvas, Instrument Serif display,
// gold accent, floating pastel confetti, elegant scroll composition.
import { useEffect, useMemo, useState } from "react";
import {
  Sparkles,
  Timer,
  Heart,
  BookHeart,
  Users,
  Users2,
  CalendarHeart,
  CalendarClock,
  Landmark,
  MapPin,
  BedDouble,
  Plane,
  Image as ImageIcon,
  Film,
  Mail,
  Gift,
  QrCode,
  MessageCircleHeart,
  HelpCircle,
  PhoneCall,
  Flower2,
} from "lucide-react";

export type SectionType =
  | "hero"
  | "countdown"
  | "couple"
  | "story"
  | "parents"
  | "family"
  | "events"
  | "schedule"
  | "venue"
  | "map"
  | "accommodation"
  | "travel"
  | "gallery"
  | "videos"
  | "rsvp"
  | "registry"
  | "upi"
  | "blessing"
  | "faq"
  | "contact"
  | "footer";

export type Section = { id: string; type: SectionType; props: Record<string, any> };

export const SECTION_CATALOG: {
  type: SectionType;
  label: string;
  icon: any;
  sub: string;
  defaults: Record<string, any>;
}[] = [
  {
    type: "hero",
    label: "Hero",
    icon: Sparkles,
    sub: "Names, date & opening moment",
    defaults: {
      eyebrow: "Together with their families",
      nameA: "Asha",
      nameB: "Rohan",
      joiner: "&",
      tagline: "Two families, one celebration",
      dateLabel: "Thursday, 20 August 2026",
      venueLine: "The Leela Palace, Bengaluru",
      ctaLabel: "RSVP now",
      ctaHref: "#rsvp",
      hashtag: "#AshaWedsRohan",
    },
  },
  {
    type: "countdown",
    label: "Countdown",
    icon: Timer,
    sub: "Live days · hours · min · sec",
    defaults: {
      title: "Counting every moment",
      targetDate: "2026-08-20T18:00:00",
    },
  },
  {
    type: "couple",
    label: "Bride & Groom",
    icon: Heart,
    sub: "Portraits and short bios",
    defaults: {
      bride: {
        name: "Asha Menon",
        role: "The Bride",
        bio: "Architect from Kochi. Loves rain and slow mornings.",
      },
      groom: {
        name: "Rohan Sharma",
        role: "The Groom",
        bio: "Product designer from Delhi. Runs on filter coffee.",
      },
    },
  },
  {
    type: "story",
    label: "Story Timeline",
    icon: BookHeart,
    sub: "How we met to today",
    defaults: {
      title: "Our Story",
      items: [
        {
          date: "May 2021",
          title: "The first message",
          body: "A late-night reply that turned into 3 hours.",
        },
        { date: "Feb 2023", title: "Kodaikanal", body: "One trip. One decision. Everything." },
        {
          date: "Dec 2025",
          title: "The proposal",
          body: "On the terrace, exactly where it started.",
        },
      ],
    },
  },
  {
    type: "parents",
    label: "Parents",
    icon: Users,
    sub: "Blessings from both sides",
    defaults: {
      title: "With the blessings of",
      brideParents: { line1: "Mr. & Mrs. Menon", line2: "Kochi" },
      groomParents: { line1: "Mr. & Mrs. Sharma", line2: "New Delhi" },
    },
  },
  {
    type: "family",
    label: "Family Members",
    icon: Users2,
    sub: "Siblings, cousins, chosen family",
    defaults: {
      title: "Our Wedding Squad",
      members: [
        { name: "Neha", role: "Maid of Honor" },
        { name: "Arjun", role: "Best Man" },
        { name: "Kavya", role: "Bridesmaid" },
        { name: "Vikram", role: "Groomsman" },
      ],
    },
  },
  {
    type: "events",
    label: "Wedding Events",
    icon: CalendarHeart,
    sub: "Haldi · Mehendi · Sangeet · Wedding",
    defaults: {
      title: "The Celebrations",
      events: [
        { name: "Haldi", date: "18 Aug 2026", time: "10:00 AM", venue: "Bride's home" },
        { name: "Mehendi", date: "18 Aug 2026", time: "5:00 PM", venue: "Poolside lawn" },
        { name: "Sangeet", date: "19 Aug 2026", time: "7:00 PM", venue: "Grand ballroom" },
        { name: "Wedding", date: "20 Aug 2026", time: "6:00 PM", venue: "The Leela Palace" },
      ],
    },
  },
  {
    type: "schedule",
    label: "Schedule",
    icon: CalendarClock,
    sub: "Hour-by-hour timeline",
    defaults: {
      title: "Day of Schedule",
      rows: [
        { time: "4:00 PM", event: "Guests arrive" },
        { time: "5:30 PM", event: "Baraat" },
        { time: "6:30 PM", event: "Ceremony begins" },
        { time: "8:00 PM", event: "Dinner & Reception" },
        { time: "11:00 PM", event: "Send-off" },
      ],
    },
  },
  {
    type: "venue",
    label: "Venue",
    icon: Landmark,
    sub: "Location, hero image, notes",
    defaults: {
      title: "The Venue",
      name: "The Leela Palace",
      address: "23, Airport Road, Bengaluru 560008",
      note: "Valet parking available at the East entrance.",
    },
  },
  {
    type: "map",
    label: "Google Maps",
    icon: MapPin,
    sub: "Directions and pinned locations",
    defaults: {
      title: "Find your way",
      query: "The Leela Palace, Bengaluru",
      note: "Tap the map to open in Google Maps.",
    },
  },
  {
    type: "accommodation",
    label: "Accommodation",
    icon: BedDouble,
    sub: "Hotel blocks & booking codes",
    defaults: {
      title: "Where to stay",
      hotels: [
        { name: "The Leela Palace", tier: "Luxury", note: "On-site · Code ASHA-ROHAN" },
        { name: "Taj Yeshwantpur", tier: "Premium", note: "12 min · Special rate ₹8,500" },
        { name: "Novotel Techpark", tier: "Comfort", note: "18 min · Bus shuttle" },
      ],
    },
  },
  {
    type: "travel",
    label: "Travel Guide",
    icon: Plane,
    sub: "Getting there + things to do",
    defaults: {
      title: "Travel Guide",
      airport: "Kempegowda International (BLR) · 45 min",
      tips: [
        "Book cabs via Uber Premier or InDrive.",
        "Weather is 24–28°C — light cotton works best.",
        "Try Vidyarthi Bhavan and MTR while in town.",
      ],
    },
  },
  {
    type: "gallery",
    label: "Gallery",
    icon: ImageIcon,
    sub: "Pre-wedding photo grid",
    defaults: {
      title: "Moments",
      layout: "grid",
      images: [
        "https://images.unsplash.com/photo-1519741497674-611481863552?w=800",
        "https://images.unsplash.com/photo-1529636798458-92182e662485?w=800",
        "https://images.unsplash.com/photo-1511285560929-80b456fea0bc?w=800",
        "https://images.unsplash.com/photo-1465495976277-4387d4b0b4c6?w=800",
        "https://images.unsplash.com/photo-1519671482749-fd09be7ccebf?w=800",
        "https://images.unsplash.com/photo-1583939003579-730e3918a45a?w=800",
      ],
    },
  },
  {
    type: "videos",
    label: "Videos",
    icon: Film,
    sub: "Save-the-date reel & more",
    defaults: {
      title: "Watch",
      embedUrl: "",
      poster: "https://images.unsplash.com/photo-1519741497674-611481863552?w=1200",
    },
  },
  {
    type: "rsvp",
    label: "RSVP",
    icon: Mail,
    sub: "Guest response form",
    defaults: {
      title: "Will you join us?",
      deadline: "Please RSVP by 20 July 2026",
      yesLabel: "Yes, I'll be there",
      noLabel: "Sadly, can't make it",
    },
  },
  {
    type: "registry",
    label: "Gift Registry",
    icon: Gift,
    sub: "Wishlist links or blessings only",
    defaults: {
      title: "Gifts & Blessings",
      note: "Your presence is our gift. If you insist, here are a few links.",
      items: [
        { label: "Amazon Wishlist", href: "#" },
        { label: "Honeymoon fund", href: "#" },
      ],
    },
  },
  {
    type: "upi",
    label: "UPI QR",
    icon: QrCode,
    sub: "Digital shagun",
    defaults: {
      title: "Digital Shagun",
      upiId: "asha@upi",
      note: "Scan or send to bless the couple.",
    },
  },
  {
    type: "blessing",
    label: "Blessing Wall",
    icon: MessageCircleHeart,
    sub: "Guest wishes wall",
    defaults: {
      title: "Leave a blessing",
      placeholder: "A word, a wish, a prayer…",
    },
  },
  {
    type: "faq",
    label: "FAQ",
    icon: HelpCircle,
    sub: "Dress code, kids, gifts",
    defaults: {
      title: "Good to know",
      items: [
        {
          q: "What's the dress code?",
          a: "Indian formal — pastels for day, jewel tones for night.",
        },
        { q: "Can I bring my kids?", a: "Absolutely, we've arranged a play corner." },
        { q: "Where do I park?", a: "Valet is complimentary at the East entrance." },
      ],
    },
  },
  {
    type: "contact",
    label: "Contact",
    icon: PhoneCall,
    sub: "Point people for the day",
    defaults: {
      title: "Reach us",
      contacts: [
        { name: "Neha (Bride's side)", phone: "+91 98xxx xxx01" },
        { name: "Arjun (Groom's side)", phone: "+91 98xxx xxx02" },
      ],
    },
  },
  {
    type: "footer",
    label: "Footer",
    icon: Flower2,
    sub: "Closing note + hashtag",
    defaults: {
      hashtag: "#AshaWedsRohan",
      tagline: "With love, from both families.",
    },
  },
];

export const DEFAULT_SITE: Section[] = SECTION_CATALOG.slice(0, 6).map((c, i) => ({
  id: `${c.type}-${i}`,
  type: c.type,
  props: JSON.parse(JSON.stringify(c.defaults)),
}));

// ------- Section Renderer -------
export function SectionRenderer({ section, isFirst }: { section: Section; isFirst: boolean }) {
  const p = section.props ?? {};
  switch (section.type) {
    case "hero":
      return <HeroSection p={p} />;
    case "countdown":
      return <CountdownSection p={p} />;
    case "couple":
      return <CoupleSection p={p} />;
    case "story":
      return <StorySection p={p} />;
    case "parents":
      return <ParentsSection p={p} />;
    case "family":
      return <FamilySection p={p} />;
    case "events":
      return <EventsSection p={p} />;
    case "schedule":
      return <ScheduleSection p={p} />;
    case "venue":
      return <VenueSection p={p} />;
    case "map":
      return <MapSection p={p} />;
    case "accommodation":
      return <AccommodationSection p={p} />;
    case "travel":
      return <TravelSection p={p} />;
    case "gallery":
      return <GallerySection p={p} />;
    case "videos":
      return <VideosSection p={p} />;
    case "rsvp":
      return <RsvpSection p={p} />;
    case "registry":
      return <RegistrySection p={p} />;
    case "upi":
      return <UpiSection p={p} />;
    case "blessing":
      return <BlessingSection p={p} />;
    case "faq":
      return <FaqSection p={p} />;
    case "contact":
      return <ContactSection p={p} />;
    case "footer":
      return <FooterSection p={p} />;
    default:
      return null;
  }
}

// Shared styles — locked to eternal-invite aesthetic
const cream = "#fbf7f2";
const ink = "#1a1730";
const gold = "#c99a3d";
const serif = { fontFamily: "'Instrument Serif', 'Cormorant Garamond', serif" } as const;

function Wrap({
  children,
  tint = "cream",
  pad = "py-20",
}: {
  children: any;
  tint?: "cream" | "white" | "warm";
  pad?: string;
}) {
  const bg = tint === "cream" ? cream : tint === "warm" ? "#fff4e6" : "#ffffff";
  return (
    <section
      className={`relative overflow-hidden ${pad} px-6 sm:px-10`}
      style={{ background: bg, color: ink }}
    >
      {children}
    </section>
  );
}

function SectionTitle({ children }: { children: any }) {
  return (
    <h3
      className="text-center font-normal leading-tight"
      style={{ ...serif, fontSize: "clamp(30px,4vw,54px)" }}
    >
      {children}
    </h3>
  );
}

function Eyebrow({ children }: { children: any }) {
  return (
    <div
      className="text-center text-[11px] font-medium uppercase tracking-[0.32em]"
      style={{ color: `${ink}99` }}
    >
      {children}
    </div>
  );
}

// ---- HERO ----
function HeroSection({ p }: { p: any }) {
  const target = useMemo(() => {
    const d = new Date(p.targetDate ?? "2026-08-20T18:00:00");
    return isNaN(d.getTime()) ? new Date(Date.now() + 41 * 864e5) : d;
  }, [p.targetDate]);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const i = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(i);
  }, []);
  const diff = Math.max(0, target.getTime() - now);
  const dd = Math.floor(diff / 864e5);
  const hh = Math.floor((diff % 864e5) / 36e5);
  const mm = Math.floor((diff % 36e5) / 6e4);
  const ss = Math.floor((diff % 6e4) / 1e3);

  return (
    <section
      className="relative overflow-hidden px-6 py-20 sm:py-28"
      style={{ background: cream, color: ink, minHeight: 640 }}
    >
      <div
        className="pointer-events-none absolute -left-24 -top-24 h-80 w-80 rounded-full opacity-70 blur-3xl"
        style={{ background: "#ffe9c9" }}
      />
      <div
        className="pointer-events-none absolute -right-24 top-16 h-96 w-96 rounded-full opacity-60 blur-3xl"
        style={{ background: "#ffd9e0" }}
      />
      <div
        className="pointer-events-none absolute bottom-0 left-1/3 h-72 w-72 rounded-full opacity-50 blur-3xl"
        style={{ background: "#e7dcff" }}
      />
      {[
        ["8%", "14%", "#f5c37a", 8],
        ["22%", "8%", "#f4a6b6", 6],
        ["78%", "10%", "#f4c86a", 7],
        ["88%", "26%", "#f6b3c3", 10],
        ["14%", "78%", "#f7d281", 6],
        ["76%", "86%", "#efd0da", 8],
        ["46%", "18%", "#f2c1cf", 5],
        ["64%", "92%", "#f5d089", 7],
      ].map(([l, t, c, s], i) => (
        <span
          key={i}
          className="absolute rounded-full opacity-80"
          style={{
            left: l as string,
            top: t as string,
            background: c as string,
            width: s as number,
            height: s as number,
          }}
        />
      ))}
      <div className="relative mx-auto flex max-w-4xl flex-col items-center text-center">
        <Eyebrow>{p.eyebrow}</Eyebrow>
        <h1
          className="mt-6 flex flex-wrap items-baseline justify-center gap-x-4 font-normal leading-[0.95]"
          style={{ ...serif, fontSize: "clamp(56px,10vw,120px)" }}
        >
          <span>{p.nameA}</span>
          <span className="italic" style={{ color: gold }}>
            {p.joiner}
          </span>
          <span>{p.nameB}</span>
        </h1>
        <p
          className="mt-4 italic"
          style={{ ...serif, fontSize: "clamp(15px,1.6vw,20px)", color: `${ink}99` }}
        >
          {p.tagline}
        </p>
        <div
          className="mt-8 text-[11px] font-medium uppercase tracking-[0.28em]"
          style={{ color: `${ink}bb` }}
        >
          {p.dateLabel}
        </div>
        <div className="mt-1 text-[13px]" style={{ color: `${ink}88` }}>
          {p.venueLine}
        </div>
        <div className="mt-8 grid grid-cols-4 gap-2 sm:gap-3">
          {[
            { n: dd, l: "Days" },
            { n: hh, l: "Hours" },
            { n: mm, l: "Minutes" },
            { n: ss, l: "Seconds" },
          ].map((b) => (
            <div
              key={b.l}
              className="min-w-[64px] rounded-xl bg-white/90 px-3 py-3 shadow-sm ring-1 ring-black/[0.04]"
            >
              <div style={{ ...serif, fontSize: "clamp(26px,3.4vw,36px)" }}>
                {String(b.n).padStart(2, "0")}
              </div>
              <div
                className="mt-0.5 text-[9px] font-medium uppercase tracking-[0.22em]"
                style={{ color: `${ink}88` }}
              >
                {b.l}
              </div>
            </div>
          ))}
        </div>
        <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
          <a
            href={p.ctaHref ?? "#rsvp"}
            className="inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-[13px] font-medium text-white shadow-sm"
            style={{ background: gold }}
          >
            <span className="text-base leading-none">♡</span>
            {p.ctaLabel}
          </a>
          <a
            href="#schedule"
            className="inline-flex items-center gap-2 rounded-full bg-white px-5 py-2.5 text-[13px] font-medium shadow-sm ring-1 ring-black/[0.06]"
            style={{ color: ink }}
          >
            <span>🗓</span>View schedule
          </a>
        </div>
        <div className="mt-10 text-[12px] font-medium tracking-wider" style={{ color: gold }}>
          {p.hashtag}
        </div>
      </div>
    </section>
  );
}

function CountdownSection({ p }: { p: any }) {
  const target = useMemo(() => {
    const d = new Date(p.targetDate);
    return isNaN(d.getTime()) ? new Date(Date.now() + 41 * 864e5) : d;
  }, [p.targetDate]);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const i = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(i);
  }, []);
  const diff = Math.max(0, target.getTime() - now);
  const dd = Math.floor(diff / 864e5),
    hh = Math.floor((diff % 864e5) / 36e5),
    mm = Math.floor((diff % 36e5) / 6e4),
    ss = Math.floor((diff % 6e4) / 1e3);
  return (
    <Wrap tint="white">
      <div className="mx-auto max-w-3xl">
        <SectionTitle>{p.title}</SectionTitle>
        <div className="mt-10 grid grid-cols-4 gap-3">
          {[
            { n: dd, l: "Days" },
            { n: hh, l: "Hours" },
            { n: mm, l: "Minutes" },
            { n: ss, l: "Seconds" },
          ].map((b) => (
            <div
              key={b.l}
              className="rounded-2xl px-4 py-6 text-center ring-1 ring-black/[0.06]"
              style={{ background: cream }}
            >
              <div style={{ ...serif, fontSize: "clamp(32px,5vw,56px)" }}>
                {String(b.n).padStart(2, "0")}
              </div>
              <div
                className="mt-1 text-[10px] font-medium uppercase tracking-[0.24em]"
                style={{ color: `${ink}88` }}
              >
                {b.l}
              </div>
            </div>
          ))}
        </div>
      </div>
    </Wrap>
  );
}

function CoupleSection({ p }: { p: any }) {
  return (
    <Wrap tint="cream">
      <div className="mx-auto max-w-5xl">
        <Eyebrow>The Couple</Eyebrow>
        <div className="mt-10 grid gap-8 md:grid-cols-2">
          {[p.bride, p.groom].map((c, i) => (
            <div key={i} className="text-center">
              <div
                className="mx-auto h-40 w-40 rounded-full ring-4"
                style={{
                  background: "linear-gradient(135deg,#ffd9e0,#ffe9c9)",
                  boxShadow: `0 0 0 4px ${cream}`,
                }}
              />
              <div className="mt-4 text-[10px] uppercase tracking-[0.28em]" style={{ color: gold }}>
                {c?.role}
              </div>
              <h4 className="mt-2 font-normal" style={{ ...serif, fontSize: 32 }}>
                {c?.name}
              </h4>
              <p className="mx-auto mt-2 max-w-sm text-sm italic" style={{ color: `${ink}99` }}>
                {c?.bio}
              </p>
            </div>
          ))}
        </div>
      </div>
    </Wrap>
  );
}

function StorySection({ p }: { p: any }) {
  return (
    <Wrap tint="white">
      <div className="mx-auto max-w-2xl">
        <SectionTitle>{p.title}</SectionTitle>
        <div className="relative mt-12 pl-8">
          <div className="absolute left-2 top-1 h-full w-px" style={{ background: `${gold}55` }} />
          {(p.items ?? []).map((it: any, i: number) => (
            <div key={i} className="relative mb-8">
              <span
                className="absolute -left-[26px] top-2 h-2.5 w-2.5 rounded-full"
                style={{ background: gold }}
              />
              <div
                className="text-[10px] font-medium uppercase tracking-[0.28em]"
                style={{ color: gold }}
              >
                {it.date}
              </div>
              <div className="mt-1 font-normal" style={{ ...serif, fontSize: 26 }}>
                {it.title}
              </div>
              <p className="mt-1 text-sm" style={{ color: `${ink}99` }}>
                {it.body}
              </p>
            </div>
          ))}
        </div>
      </div>
    </Wrap>
  );
}

function ParentsSection({ p }: { p: any }) {
  return (
    <Wrap tint="cream">
      <div className="mx-auto max-w-3xl text-center">
        <SectionTitle>{p.title}</SectionTitle>
        <div className="mt-10 grid gap-8 md:grid-cols-2">
          {[p.brideParents, p.groomParents].map((x, i) => (
            <div key={i}>
              <div className="text-[10px] uppercase tracking-[0.28em]" style={{ color: gold }}>
                {i === 0 ? "Bride's Parents" : "Groom's Parents"}
              </div>
              <div className="mt-2" style={{ ...serif, fontSize: 26 }}>
                {x?.line1}
              </div>
              <div className="text-sm italic" style={{ color: `${ink}88` }}>
                {x?.line2}
              </div>
            </div>
          ))}
        </div>
      </div>
    </Wrap>
  );
}

function FamilySection({ p }: { p: any }) {
  return (
    <Wrap tint="white">
      <div className="mx-auto max-w-4xl">
        <SectionTitle>{p.title}</SectionTitle>
        <div className="mt-10 grid grid-cols-2 gap-6 md:grid-cols-4">
          {(p.members ?? []).map((m: any, i: number) => (
            <div key={i} className="text-center">
              <div
                className="mx-auto h-24 w-24 rounded-full"
                style={{ background: `linear-gradient(135deg,#ffe9c9,#ffd9e0)` }}
              />
              <div className="mt-3" style={{ ...serif, fontSize: 20 }}>
                {m.name}
              </div>
              <div className="text-[10px] uppercase tracking-[0.24em]" style={{ color: gold }}>
                {m.role}
              </div>
            </div>
          ))}
        </div>
      </div>
    </Wrap>
  );
}

function EventsSection({ p }: { p: any }) {
  return (
    <Wrap tint="cream">
      <div className="mx-auto max-w-5xl">
        <SectionTitle>{p.title}</SectionTitle>
        <div className="mt-10 grid gap-4 md:grid-cols-2">
          {(p.events ?? []).map((e: any, i: number) => (
            <div key={i} className="rounded-2xl bg-white/80 p-5 ring-1 ring-black/[0.04]">
              <div className="flex items-baseline justify-between">
                <div style={{ ...serif, fontSize: 26 }}>{e.name}</div>
                <div className="text-[11px] uppercase tracking-[0.24em]" style={{ color: gold }}>
                  {e.time}
                </div>
              </div>
              <div className="mt-1 text-sm" style={{ color: `${ink}99` }}>
                {e.date} · {e.venue}
              </div>
            </div>
          ))}
        </div>
      </div>
    </Wrap>
  );
}

function ScheduleSection({ p }: { p: any }) {
  return (
    <Wrap tint="white">
      <div className="mx-auto max-w-2xl">
        <SectionTitle>{p.title}</SectionTitle>
        <div className="mt-10 divide-y divide-black/5">
          {(p.rows ?? []).map((r: any, i: number) => (
            <div key={i} className="flex items-center justify-between py-4">
              <div
                className="text-[12px] font-medium uppercase tracking-[0.24em]"
                style={{ color: gold }}
              >
                {r.time}
              </div>
              <div style={{ ...serif, fontSize: 22 }}>{r.event}</div>
            </div>
          ))}
        </div>
      </div>
    </Wrap>
  );
}

function VenueSection({ p }: { p: any }) {
  return (
    <Wrap tint="cream">
      <div className="mx-auto max-w-4xl text-center">
        <SectionTitle>{p.title}</SectionTitle>
        <div className="mt-8 overflow-hidden rounded-2xl ring-1 ring-black/[0.06]">
          <div
            className="h-56 w-full"
            style={{ background: "linear-gradient(135deg,#ffe9c9,#ffd9e0,#e7dcff)" }}
          />
          <div className="bg-white p-6">
            <div style={{ ...serif, fontSize: 28 }}>{p.name}</div>
            <div className="mt-1 text-sm" style={{ color: `${ink}88` }}>
              {p.address}
            </div>
            {p.note && (
              <div className="mt-3 text-xs italic" style={{ color: `${ink}77` }}>
                {p.note}
              </div>
            )}
          </div>
        </div>
      </div>
    </Wrap>
  );
}

function MapSection({ p }: { p: any }) {
  const src = `https://www.google.com/maps?q=${encodeURIComponent(p.query ?? "")}&output=embed`;
  return (
    <Wrap tint="white">
      <div className="mx-auto max-w-4xl">
        <SectionTitle>{p.title}</SectionTitle>
        <div className="mt-8 overflow-hidden rounded-2xl ring-1 ring-black/[0.06]">
          <iframe title="map" src={src} className="h-72 w-full border-0" loading="lazy" />
        </div>
        {p.note && (
          <div className="mt-3 text-center text-xs italic" style={{ color: `${ink}77` }}>
            {p.note}
          </div>
        )}
      </div>
    </Wrap>
  );
}

function AccommodationSection({ p }: { p: any }) {
  return (
    <Wrap tint="cream">
      <div className="mx-auto max-w-4xl">
        <SectionTitle>{p.title}</SectionTitle>
        <div className="mt-10 space-y-3">
          {(p.hotels ?? []).map((h: any, i: number) => (
            <div
              key={i}
              className="flex items-center justify-between rounded-2xl bg-white/80 p-4 ring-1 ring-black/[0.04]"
            >
              <div>
                <div style={{ ...serif, fontSize: 22 }}>{h.name}</div>
                <div className="text-xs" style={{ color: `${ink}88` }}>
                  {h.note}
                </div>
              </div>
              <div className="text-[10px] uppercase tracking-[0.24em]" style={{ color: gold }}>
                {h.tier}
              </div>
            </div>
          ))}
        </div>
      </div>
    </Wrap>
  );
}

function TravelSection({ p }: { p: any }) {
  return (
    <Wrap tint="white">
      <div className="mx-auto max-w-3xl">
        <SectionTitle>{p.title}</SectionTitle>
        <div
          className="mt-8 rounded-2xl p-6 ring-1 ring-black/[0.06]"
          style={{ background: cream }}
        >
          <div className="text-[11px] uppercase tracking-[0.24em]" style={{ color: gold }}>
            Nearest airport
          </div>
          <div className="mt-1" style={{ ...serif, fontSize: 22 }}>
            {p.airport}
          </div>
          <ul className="mt-6 space-y-2 text-sm" style={{ color: `${ink}99` }}>
            {(p.tips ?? []).map((t: string, i: number) => (
              <li key={i}>• {t}</li>
            ))}
          </ul>
        </div>
      </div>
    </Wrap>
  );
}

function GallerySection({ p }: { p: any }) {
  return (
    <Wrap tint="cream">
      <div className="mx-auto max-w-5xl">
        <SectionTitle>{p.title}</SectionTitle>
        <div className="mt-10 grid grid-cols-2 gap-3 md:grid-cols-3">
          {(p.images ?? []).map((src: string, i: number) => (
            <div
              key={i}
              className="aspect-square overflow-hidden rounded-2xl ring-1 ring-black/[0.06]"
            >
              <img src={src} alt="" className="h-full w-full object-cover" loading="lazy" />
            </div>
          ))}
        </div>
      </div>
    </Wrap>
  );
}

function VideosSection({ p }: { p: any }) {
  return (
    <Wrap tint="white">
      <div className="mx-auto max-w-3xl">
        <SectionTitle>{p.title}</SectionTitle>
        <div className="mt-8 aspect-video overflow-hidden rounded-2xl ring-1 ring-black/[0.06]">
          {p.embedUrl ? (
            <iframe title="video" src={p.embedUrl} className="h-full w-full" allowFullScreen />
          ) : (
            <div
              className="h-full w-full bg-cover bg-center"
              style={{ backgroundImage: `url(${p.poster})` }}
            />
          )}
        </div>
      </div>
    </Wrap>
  );
}

function RsvpSection({ p }: { p: any }) {
  return (
    <section id="rsvp" className="px-6 py-20" style={{ background: cream, color: ink }}>
      <div className="mx-auto max-w-lg text-center">
        <SectionTitle>{p.title}</SectionTitle>
        <p className="mt-3 text-sm italic" style={{ color: `${ink}88` }}>
          {p.deadline}
        </p>
        <div className="mt-8 grid gap-3">
          <input
            placeholder="Your name"
            className="rounded-full bg-white px-4 py-3 text-sm ring-1 ring-black/[0.06] focus:outline-none"
          />
          <input
            placeholder="Email or phone"
            className="rounded-full bg-white px-4 py-3 text-sm ring-1 ring-black/[0.06] focus:outline-none"
          />
          <div className="mt-2 flex gap-3">
            <button
              className="flex-1 rounded-full px-4 py-3 text-sm font-medium text-white"
              style={{ background: gold }}
            >
              {p.yesLabel}
            </button>
            <button className="flex-1 rounded-full bg-white px-4 py-3 text-sm font-medium ring-1 ring-black/[0.06]">
              {p.noLabel}
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}

function RegistrySection({ p }: { p: any }) {
  return (
    <Wrap tint="white">
      <div className="mx-auto max-w-2xl text-center">
        <SectionTitle>{p.title}</SectionTitle>
        <p className="mx-auto mt-3 max-w-md text-sm italic" style={{ color: `${ink}99` }}>
          {p.note}
        </p>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          {(p.items ?? []).map((it: any, i: number) => (
            <a
              key={i}
              href={it.href}
              className="rounded-full bg-white px-5 py-2.5 text-sm ring-1 ring-black/[0.08]"
              style={{ color: ink }}
            >
              {it.label}
            </a>
          ))}
        </div>
      </div>
    </Wrap>
  );
}

function UpiSection({ p }: { p: any }) {
  const qr = `https://api.qrserver.com/v1/create-qr-code/?size=200x200&data=${encodeURIComponent(`upi://pay?pa=${p.upiId}`)}`;
  return (
    <Wrap tint="cream">
      <div className="mx-auto max-w-md text-center">
        <SectionTitle>{p.title}</SectionTitle>
        <div className="mx-auto mt-8 inline-flex flex-col items-center rounded-2xl bg-white p-6 ring-1 ring-black/[0.06]">
          <img src={qr} alt="UPI QR" className="h-44 w-44" />
          <div className="mt-3 text-sm font-medium">{p.upiId}</div>
          <div className="mt-1 text-xs italic" style={{ color: `${ink}77` }}>
            {p.note}
          </div>
        </div>
      </div>
    </Wrap>
  );
}

function BlessingSection({ p }: { p: any }) {
  return (
    <Wrap tint="white">
      <div className="mx-auto max-w-lg text-center">
        <SectionTitle>{p.title}</SectionTitle>
        <textarea
          rows={4}
          placeholder={p.placeholder}
          className="mt-6 w-full rounded-2xl bg-white px-4 py-3 text-sm ring-1 ring-black/[0.06] focus:outline-none"
        />
        <button
          className="mt-3 rounded-full px-5 py-2.5 text-sm font-medium text-white"
          style={{ background: gold }}
        >
          Send blessing
        </button>
      </div>
    </Wrap>
  );
}

function FaqSection({ p }: { p: any }) {
  return (
    <Wrap tint="cream">
      <div className="mx-auto max-w-2xl">
        <SectionTitle>{p.title}</SectionTitle>
        <div className="mt-8 space-y-3">
          {(p.items ?? []).map((f: any, i: number) => (
            <details key={i} className="group rounded-2xl bg-white p-4 ring-1 ring-black/[0.06]">
              <summary
                className="cursor-pointer list-none font-medium"
                style={{ ...serif, fontSize: 20 }}
              >
                {f.q}
              </summary>
              <p className="mt-2 text-sm" style={{ color: `${ink}99` }}>
                {f.a}
              </p>
            </details>
          ))}
        </div>
      </div>
    </Wrap>
  );
}

function ContactSection({ p }: { p: any }) {
  return (
    <Wrap tint="white">
      <div className="mx-auto max-w-2xl text-center">
        <SectionTitle>{p.title}</SectionTitle>
        <div className="mt-8 grid gap-4 md:grid-cols-2">
          {(p.contacts ?? []).map((c: any, i: number) => (
            <div
              key={i}
              className="rounded-2xl p-5 ring-1 ring-black/[0.06]"
              style={{ background: cream }}
            >
              <div style={{ ...serif, fontSize: 22 }}>{c.name}</div>
              <div className="mt-1 text-sm" style={{ color: gold }}>
                {c.phone}
              </div>
            </div>
          ))}
        </div>
      </div>
    </Wrap>
  );
}

function FooterSection({ p }: { p: any }) {
  return (
    <section className="px-6 py-14 text-center" style={{ background: cream, color: ink }}>
      <div className="text-[13px] font-medium tracking-[0.28em]" style={{ color: gold }}>
        {p.hashtag}
      </div>
      <div className="mt-2 text-sm italic" style={{ color: `${ink}88` }}>
        {p.tagline}
      </div>
    </section>
  );
}
