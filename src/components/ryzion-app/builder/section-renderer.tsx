"use client";

import * as React from "react";
import { motion, useReducedMotion, type Variants } from "motion/react";
import {
  BedDouble,
  Check,
  ExternalLink,
  Gift,
  Heart,
  MapPin,
  MessageCircleHeart,
  Phone,
  Plane,
  QrCode,
} from "lucide-react";
import {
  isVenuePrompt,
  readEventSlots,
  resolveEventIcon,
  type BuilderSection,
  type SectionStyle,
  type SiteOrnament,
  type WebsiteTheme,
} from "@/lib/builder-types";
import { cn } from "@/lib/utils";
import { useServerFn } from "@tanstack/react-start";
import { submitWeddingRsvp, getWeddingGuestForRsvp } from "@/lib/invitation.functions";
import { recordConsent } from "@/lib/consent.functions";
import {
  ConsentCheckboxes,
  ConsentFootnote,
  initialConsentState,
  requiredConsentsGiven,
  toDecisions,
  type ConsentState,
} from "@/components/ryzion/consent-checkboxes";
import type { ConsentPurpose } from "@/lib/consent";
import { getDomainUrl } from "@/lib/domain";
import { toIsoDate } from "@/lib/date-parse";
import {
  ArchFrame,
  DateBadge,
  EventIllustration,
  FloralSprig,
  FloralSpray,
  HangingPair,
  OrnateDivider,
} from "./ornaments";

// Mock api client for client rsvp demo fallback
async function api(path: string, options: { method?: string; body?: any } = {}) {
  console.log("Mock API:", path, options);
  return { success: true };
}

export type Device = "desktop" | "tablet" | "mobile";

/**
 * Whether the tree is rendering inside the editor canvas. Placeholder boxes ("Venue photo",
 * "Photo 1", a blank QR) are editing prompts; on the live site they read as an unfinished page,
 * so MediaPlaceholder and the other prompt visuals render nothing outside the editor.
 */
const EditingContext = React.createContext(false);

/**
 * The theme's illustrated layer ("none" for every plain design). Shared atoms — headings,
 * surfaces — read it so an ornate theme dresses every section, not only the ones with their own
 * ornate layout (hero, events, footer).
 */
const OrnamentContext = React.createContext<SiteOrnament>("none");

/* ============================================================
   Style plumbing
   ============================================================ */

const SHADOWS: Record<NonNullable<SectionStyle["shadow"]>, string> = {
  none: "none",
  sm: "0 2px 8px rgb(0 0 0 / 0.08)",
  md: "0 10px 30px -8px rgb(0 0 0 / 0.2)",
  lg: "0 24px 60px -16px rgb(0 0 0 / 0.35)",
  glow: "0 0 48px -6px color-mix(in srgb, var(--site-primary) 55%, transparent)",
};

/**
 * A CSS `url()` value, quoted and escaped. Unquoted, a URL containing a space, quote or bracket
 * broke the declaration and the background never showed.
 */
function cssUrl(url: string): string {
  return `url("${url.replace(/["\\\n\r]/g, (c) => encodeURIComponent(c))}")`;
}

function outerStyle(style: SectionStyle): React.CSSProperties {
  const css: React.CSSProperties = {
    paddingTop: style.paddingY ?? 96,
    paddingBottom: style.paddingY ?? 96,
    paddingLeft: style.paddingX ?? 24,
    paddingRight: style.paddingX ?? 24,
    textAlign: style.align ?? "center",
    color: style.textColor || undefined,
    position: "relative",
    overflow: "hidden",
  };
  if (style.background) css.background = style.background;
  if (style.gradient) css.backgroundImage = style.gradient;
  if (style.backgroundImage) {
    css.backgroundImage = cssUrl(style.backgroundImage);
    css.backgroundSize = "cover";
    css.backgroundPosition = "center";
    if (style.parallax) css.backgroundAttachment = "fixed";
  }
  if (style.borderWidth) {
    css.borderTop = `${style.borderWidth}px solid ${style.borderColor || "var(--site-primary)"}`;
    css.borderBottom = css.borderTop;
  }
  if (style.borderRadius) css.borderRadius = style.borderRadius;
  if (style.shadow && style.shadow !== "none") css.boxShadow = SHADOWS[style.shadow];
  return css;
}

function headingStyle(style: SectionStyle): React.CSSProperties {
  return {
    fontFamily: style.headingFont ? `'${style.headingFont}', serif` : "var(--site-display)",
    fontSize: `${((style.headingScale ?? 100) / 100) * 2.25}rem`,
    lineHeight: 1.15,
    color: style.textColor || "var(--site-text)",
  };
}

const accent = (style: SectionStyle) => style.accentColor || "var(--site-primary)";

/* ============================================================
   Animation wrapper
   ============================================================ */

const VARIANTS: Record<string, Variants> = {
  fade: { hidden: { opacity: 0 }, visible: { opacity: 1 } },
  "slide-up": { hidden: { opacity: 0, y: 44 }, visible: { opacity: 1, y: 0 } },
  "slide-left": { hidden: { opacity: 0, x: 56 }, visible: { opacity: 1, x: 0 } },
  "slide-right": { hidden: { opacity: 0, x: -56 }, visible: { opacity: 1, x: 0 } },
  zoom: { hidden: { opacity: 0, scale: 0.9 }, visible: { opacity: 1, scale: 1 } },
  rotate: {
    hidden: { opacity: 0, rotate: -4, scale: 0.96 },
    visible: { opacity: 1, rotate: 0, scale: 1 },
  },
  reveal: {
    hidden: { opacity: 0, clipPath: "inset(0 0 100% 0)" },
    visible: { opacity: 1, clipPath: "inset(0 0 0% 0)" },
  },
};

function Animated({
  style,
  children,
  className,
}: {
  style: SectionStyle;
  children: React.ReactNode;
  className?: string;
}) {
  const reduced = useReducedMotion();
  const kind = style.animation ?? "none";
  if (reduced || kind === "none" || kind === "typing")
    return <div className={className}>{children}</div>;
  const v = VARIANTS[kind] ?? VARIANTS.fade!;
  return (
    <motion.div
      className={className}
      variants={v}
      initial="hidden"
      whileInView="visible"
      viewport={{ once: true, margin: "-60px" }}
      transition={{ duration: style.animationDuration ?? 0.8, ease: [0.22, 1, 0.36, 1] }}
    >
      {children}
    </motion.div>
  );
}

/** Character-by-character typing effect (used when animation === "typing"). */
function TypingText({
  text,
  className,
  style,
}: {
  text: string;
  className?: string;
  style?: React.CSSProperties;
}) {
  const [shown, setShown] = React.useState(0);
  const reduced = useReducedMotion();
  React.useEffect(() => {
    if (reduced) return setShown(text.length);
    setShown(0);
    const id = setInterval(() => setShown((s) => (s >= text.length ? s : s + 1)), 55);
    return () => clearInterval(id);
  }, [text, reduced]);
  return (
    <span className={className} style={style} aria-label={text}>
      {text.slice(0, shown)}
      {shown < text.length && <span className="animate-caret-blink">|</span>}
    </span>
  );
}

/* ============================================================
   Small themed atoms
   ============================================================ */

function Eyebrow({ children, style }: { children: React.ReactNode; style: SectionStyle }) {
  return (
    <p className="text-xs uppercase tracking-[0.35em]" style={{ color: accent(style) }}>
      {children}
    </p>
  );
}

function Heading({ text, style }: { text: string; style: SectionStyle }) {
  const ornament = React.useContext(OrnamentContext);
  if (ornament !== "none") {
    // Ornate themes set headings in a calligraphic script: synthetic bold smears it, so it stays
    // at its natural weight, a touch larger, over an ornamental rule.
    return (
      <>
        <h2
          className="mt-3 font-normal"
          style={{
            ...headingStyle(style),
            fontSize: `${((style.headingScale ?? 100) / 100) * 2.75}rem`,
            color: style.textColor || "var(--site-primary)",
          }}
        >
          {text}
        </h2>
        <OrnateDivider ornament={ornament} className="mt-3" />
      </>
    );
  }
  return (
    <h2 className="mt-3 font-bold" style={headingStyle(style)}>
      {text}
    </h2>
  );
}

function SiteButton({
  children,
  href,
  onClick,
  disabled,
  type,
}: {
  children: React.ReactNode;
  href?: string;
  onClick?: () => void;
  disabled?: boolean;
  type?: "submit";
}) {
  const css: React.CSSProperties = {
    background: "var(--site-primary)",
    color: "var(--site-bg)",
    borderRadius: "var(--site-btn-radius)",
  };
  const cls =
    "inline-flex h-12 items-center justify-center gap-2 px-8 text-sm font-semibold shadow-lg transition-all hover:brightness-110 active:scale-[0.98] disabled:opacity-60";
  if (href)
    return (
      <a href={href} className={cls} style={css}>
        {children}
      </a>
    );
  return (
    <button type={type} onClick={onClick} disabled={disabled} className={cls} style={css}>
      {children}
    </button>
  );
}

function Surface({ children, className }: { children: React.ReactNode; className?: string }) {
  const ornate = React.useContext(OrnamentContext) !== "none";
  return (
    <div
      className={cn("border p-6", className)}
      style={{
        background: "color-mix(in srgb, var(--site-surface) 88%, transparent)",
        // Ornate themes edge their cards in the theme's gold, like the frame around the title.
        borderColor: ornate
          ? "color-mix(in srgb, var(--site-metallic) 45%, transparent)"
          : "color-mix(in srgb, var(--site-text) 10%, transparent)",
        borderRadius: 18,
      }}
    >
      {children}
    </div>
  );
}

/**
 * The countdown's target as an instant. A date-and-time ("2026-12-20T18:00") keeps its time; a
 * typed date ("20th December 2026", "Dec 20-21, 2026") counts to local midnight that day. Plain
 * `new Date(text)` showed NaN for the first and counted to 2021 for the second.
 */
function countdownTarget(target: string): Date | null {
  if (/^\d{4}-\d{2}-\d{2}T/.test(target)) {
    const d = new Date(target);
    if (!Number.isNaN(d.getTime())) return d;
  }
  const iso = toIsoDate(target);
  return iso ? new Date(`${iso}T00:00:00`) : null;
}

function ThemedCountdown({ target }: { target?: string }) {
  const [parts, setParts] = React.useState<{ label: string; value: number }[] | null>(null);
  React.useEffect(() => {
    const t = target ? countdownTarget(target) : new Date(Date.now() + 42 * 86_400_000);
    if (!t) {
      setParts(null); // unreadable date: show "--" rather than NaN
      return;
    }
    const compute = () => {
      const ms = Math.max(0, t.getTime() - Date.now());
      setParts([
        { label: "Days", value: Math.floor(ms / 86_400_000) },
        { label: "Hours", value: Math.floor(ms / 3_600_000) % 24 },
        { label: "Minutes", value: Math.floor(ms / 60_000) % 60 },
        { label: "Seconds", value: Math.floor(ms / 1000) % 60 },
      ]);
    };
    compute();
    const id = setInterval(compute, 1000);
    return () => clearInterval(id);
  }, [target]);

  return (
    <div className="flex flex-wrap justify-center gap-3" role="timer">
      {(
        parts ?? ["Days", "Hours", "Minutes", "Seconds"].map((label) => ({ label, value: NaN }))
      ).map((u) => (
        <div
          key={u.label}
          className="flex min-w-[4.5rem] flex-col items-center border px-4 py-3"
          style={{
            background: "color-mix(in srgb, var(--site-surface) 85%, transparent)",
            borderColor: "color-mix(in srgb, var(--site-text) 10%, transparent)",
            borderRadius: 16,
          }}
        >
          <span
            className="text-3xl font-bold tabular-nums"
            style={{ fontFamily: "var(--site-display)" }}
          >
            {Number.isNaN(u.value) ? "--" : String(u.value).padStart(2, "0")}
          </span>
          <span
            className="mt-1 text-[10px] uppercase tracking-[0.2em]"
            style={{ color: "var(--site-muted)" }}
          >
            {u.label}
          </span>
        </div>
      ))}
    </div>
  );
}

function MediaPlaceholder({ label, ratio = "4/5" }: { label: string; ratio?: string }) {
  const editing = React.useContext(EditingContext);
  if (!editing) return null;
  return (
    <div
      className="flex w-full items-center justify-center"
      style={{
        aspectRatio: ratio,
        borderRadius: 16,
        background:
          "linear-gradient(135deg, color-mix(in srgb, var(--site-primary) 22%, var(--site-surface)), color-mix(in srgb, var(--site-accent) 18%, var(--site-surface)))",
        color: "var(--site-muted)",
      }}
    >
      <span className="text-xs uppercase tracking-[0.2em]">{label}</span>
    </div>
  );
}

function embedUrl(url: string): string | null {
  const yt = url.match(/(?:youtube\.com\/(?:watch\?v=|shorts\/|embed\/)|youtu\.be\/)([\w-]{6,})/);
  if (yt) return `https://www.youtube.com/embed/${yt[1]}`;
  const vm = url.match(/vimeo\.com\/(\d+)/);
  if (vm) return `https://player.vimeo.com/video/${vm[1]}`;
  return null;
}

/* ============================================================
   Per-section renderers
   ============================================================ */

type D = Record<string, any>;
interface Ctx {
  data: D;
  style: SectionStyle;
  theme: WebsiteTheme;
  editing?: boolean;
  slug?: string;
  whiteLabelEnabled?: boolean;
}

/** Alt text for the hero photo: the couple's names. */
function heroAlt(data: D): string {
  return [data.nameA, data.nameB].filter(Boolean).join(" & ") || "Cover photo";
}

/**
 * Hero of an ornate theme: lanterns (or bell garlands) hanging from the top of the page, and the
 * names inside an arched frame — first name in the primary colour, the joiner in gold, the second
 * name in the accent — over an ornamental rule and the tagline in script.
 *
 * Sizes use container units (`cqw`), not viewport media queries, so the builder's phone preview
 * lays out exactly like a real phone.
 */
function OrnateHero({ data, style, ornament }: Ctx & { ornament: SiteOrnament }) {
  const typing = style.animation === "typing";
  const scale = (style.headingScale ?? 100) / 100;
  const script: React.CSSProperties = {
    fontFamily: style.headingFont ? `'${style.headingFont}', serif` : "var(--site-display)",
  };
  return (
    <div className="@container relative mx-auto flex min-h-[70vh] max-w-3xl flex-col items-center justify-center">
      <HangingPair ornament={ornament} top={-(style.paddingY ?? 96)} />
      <ArchFrame ornament={ornament} className="w-[86%] max-w-2xl @xl:w-full">
        {data.image && (
          <img
            src={data.image}
            alt={heroAlt(data)}
            className="mx-auto mb-5 aspect-square w-[34cqw] max-w-40 rounded-full object-cover"
            style={{ boxShadow: "0 0 0 3px var(--site-metallic), 0 0 0 7px var(--site-bg)" }}
          />
        )}
        {data.eyebrow && <Eyebrow style={style}>{data.eyebrow}</Eyebrow>}
        <h1
          className="mt-4 text-balance font-normal leading-[1.15]"
          style={{
            ...script,
            // Script capitals swash well past their advance width, so phones get a size whose
            // ink — not just its layout box — fits inside the frame.
            fontSize: `calc(${scale} * clamp(1.9rem, 9.5cqw, 4.6rem))`,
            color: style.textColor || "var(--site-primary)",
          }}
        >
          {data.nameA}
          {data.nameB && (
            <>
              <span className="mx-[0.25em]" style={{ color: "var(--site-metallic)" }}>
                {data.joiner || "&"}
              </span>
              <span style={{ color: style.textColor || "var(--site-accent)" }}>{data.nameB}</span>
            </>
          )}
        </h1>
        <OrnateDivider ornament={ornament} className="mt-4" />
        {data.tagline && (
          <p
            className="mt-3 text-balance leading-tight"
            style={{
              ...script,
              fontSize: `calc(${scale} * clamp(1.9rem, 8cqw, 3.2rem))`,
              color: accent(style),
            }}
          >
            {typing ? <TypingText text={String(data.tagline)} /> : data.tagline}
          </p>
        )}
        {data.dateLabel && (
          <p className="mt-6 text-xs font-semibold uppercase tracking-[0.3em] @md:text-sm">
            {data.dateLabel}
          </p>
        )}
        {data.venueLine && (
          <p className="mt-1 text-sm" style={{ color: "var(--site-muted)" }}>
            {data.venueLine}
          </p>
        )}
        {data.ctaLabel && (
          <div className="mt-7">
            <SiteButton href={data.ctaHref || "#rsvp"}>
              <Heart className="h-4 w-4" /> {data.ctaLabel}
            </SiteButton>
          </div>
        )}
      </ArchFrame>
    </div>
  );
}

function HeroSection(ctx: Ctx) {
  const ornament = React.useContext(OrnamentContext);
  if (ornament !== "none") return <OrnateHero {...ctx} ornament={ornament} />;
  const { data, style } = ctx;
  const typing = style.animation === "typing";
  const scale = (style.headingScale ?? 100) / 100;
  return (
    <div className="@container relative mx-auto flex min-h-[70vh] max-w-4xl flex-col items-center justify-center">
      {data.image && (
        <img
          src={data.image}
          alt={heroAlt(data)}
          className="mb-8 aspect-[4/5] w-[min(18rem,62cqw)] rounded-t-full object-cover"
          style={{ boxShadow: SHADOWS.lg }}
        />
      )}
      <Eyebrow style={style}>{data.eyebrow}</Eyebrow>
      <h1
        className="mt-6 text-balance font-bold leading-tight [overflow-wrap:anywhere]"
        style={{
          ...headingStyle(style),
          // Scales with the container (so the builder's phone preview matches a real phone). A
          // fixed 4.5rem clipped names on phones: guests saw "sha & Groon".
          fontSize: `calc(${scale} * clamp(2.25rem, 11cqw, 4.5rem))`,
        }}
      >
        {data.nameA}
        {data.nameB && (
          <>
            <span className="mx-[0.3em]" style={{ color: accent(style) }}>
              {data.joiner || "&"}
            </span>
            {data.nameB}
          </>
        )}
      </h1>
      {data.tagline && (
        <p
          className="mt-5 max-w-md text-lg italic"
          style={{ color: "var(--site-muted)", fontFamily: "var(--site-display)" }}
        >
          {typing ? <TypingText text={String(data.tagline)} /> : data.tagline}
        </p>
      )}
      <p className="mt-8 text-sm uppercase tracking-[0.3em]">{data.dateLabel}</p>
      {data.venueLine && (
        <p className="mt-1 text-sm" style={{ color: "var(--site-muted)" }}>
          {data.venueLine}
        </p>
      )}
      {data.ctaLabel && (
        <div className="mt-9">
          <SiteButton href={data.ctaHref || "#rsvp"}>
            <Heart className="h-4 w-4" /> {data.ctaLabel}
          </SiteButton>
        </div>
      )}
    </div>
  );
}

function CountdownSection({ data }: Ctx) {
  return (
    <div className="mx-auto max-w-3xl">
      {data.heading && (
        <p
          className="mb-8 text-sm uppercase tracking-[0.3em]"
          style={{ color: "var(--site-muted)" }}
        >
          {data.heading}
        </p>
      )}
      <ThemedCountdown target={data.target || undefined} />
    </div>
  );
}

function CoupleSection({ data, style }: Ctx) {
  return (
    <div className="mx-auto max-w-4xl">
      <Heading text={data.heading} style={style} />
      <div className="mt-12 grid gap-6 sm:grid-cols-2">
        {(data.people ?? []).map((p: D, i: number) => (
          <Surface key={i} className="text-center">
            {p.image ? (
              <img
                src={p.image}
                alt={p.name}
                className="mx-auto h-36 w-36 rounded-full object-cover"
                loading="lazy"
              />
            ) : (
              <div
                className="mx-auto flex h-36 w-36 items-center justify-center rounded-full text-3xl font-bold"
                style={{
                  background: "color-mix(in srgb, var(--site-primary) 18%, transparent)",
                  color: accent(style),
                  fontFamily: "var(--site-display)",
                }}
              >
                {String(p.name ?? "?").charAt(0)}
              </div>
            )}
            <h3 className="mt-5 text-xl font-bold" style={{ fontFamily: "var(--site-display)" }}>
              {p.name}
            </h3>
            <p
              className="mt-1 text-xs uppercase tracking-[0.25em]"
              style={{ color: accent(style) }}
            >
              {p.role}
            </p>
            {p.bio && (
              <p className="mt-3 text-sm leading-relaxed" style={{ color: "var(--site-muted)" }}>
                {p.bio}
              </p>
            )}
          </Surface>
        ))}
      </div>
    </div>
  );
}

function StorySection({ data, style }: Ctx) {
  return (
    <div className="mx-auto max-w-3xl">
      <Heading text={data.heading} style={style} />
      <div className="relative mt-12 space-y-8 text-left before:absolute before:inset-y-0 before:left-[7px] before:w-px before:bg-[color-mix(in_srgb,var(--site-primary)_45%,transparent)]">
        {(data.chapters ?? []).map((c: D, i: number) => (
          <div key={i} className="relative pl-10">
            <span
              className="absolute left-0 top-1.5 h-[15px] w-[15px] rounded-full"
              style={{ background: accent(style) }}
              aria-hidden
            />
            <p
              className="text-xs font-semibold uppercase tracking-[0.25em]"
              style={{ color: accent(style) }}
            >
              {c.year}
            </p>
            <h3 className="mt-1 text-xl font-bold" style={{ fontFamily: "var(--site-display)" }}>
              {c.title}
            </h3>
            <p className="mt-1.5 text-sm leading-relaxed" style={{ color: "var(--site-muted)" }}>
              {c.text}
            </p>
          </div>
        ))}
      </div>
    </div>
  );
}

function ParentsSection({ data, style }: Ctx) {
  return (
    <div className="mx-auto max-w-3xl">
      <Heading text={data.heading} style={style} />
      <div className="mt-10 grid gap-6 sm:grid-cols-2">
        {(data.sides ?? []).map((s: D, i: number) => (
          <Surface key={i} className="text-center">
            <p className="text-xs uppercase tracking-[0.25em]" style={{ color: accent(style) }}>
              {s.label}
            </p>
            <p className="mt-3 text-lg" style={{ fontFamily: "var(--site-display)" }}>
              {s.names}
            </p>
          </Surface>
        ))}
      </div>
    </div>
  );
}

function FamilySection({ data, style }: Ctx) {
  return (
    <div className="mx-auto max-w-4xl">
      <Heading text={data.heading} style={style} />
      <div className="mt-10 grid gap-6 sm:grid-cols-2">
        {(data.groups ?? []).map((g: D, i: number) => (
          <Surface key={i}>
            <p className="text-xs uppercase tracking-[0.25em]" style={{ color: accent(style) }}>
              {g.label}
            </p>
            <ul className="mt-4 space-y-2.5 text-left">
              {(g.members ?? []).map((m: D, j: number) => (
                <li key={j} className="flex items-baseline justify-between gap-3 text-sm">
                  <span className="font-medium">{m.name}</span>
                  <span style={{ color: "var(--site-muted)" }}>{m.relation}</span>
                </li>
              ))}
            </ul>
          </Surface>
        ))}
      </div>
    </div>
  );
}

/** An event's time slots that have anything to show (the editor can leave blank rows). */
const filledSlots = (ev: D) => readEventSlots(ev).filter((s) => s.time.trim() || s.label.trim());

/**
 * The timings panel of an ornate event row. The first slot is headed "Timings" unless it has its
 * own label; later labelled slots ("Julwa", "Ruqsati") get a ribbon of their own.
 */
function TimingsPanel({ ev, className }: { ev: D; className?: string }) {
  const slots = filledSlots(ev);
  if (!slots.length) return null;
  return (
    <div
      className={cn("relative rounded-2xl border px-4 py-3 text-center", className)}
      style={{
        background: "color-mix(in srgb, var(--site-bg) 55%, var(--site-surface))",
        borderColor: "color-mix(in srgb, var(--site-primary) 28%, transparent)",
      }}
    >
      {slots.map((s, i) => {
        const label = s.label.trim();
        return (
          <div key={i} className={i ? "mt-3" : undefined}>
            {i === 0 ? (
              <p
                className="text-xl leading-none"
                style={{ fontFamily: "var(--site-display)", color: "var(--site-primary)" }}
              >
                {label || "Timings"}
                <span aria-hidden> ♥</span>
              </p>
            ) : label ? (
              <p
                className="mx-auto inline-block px-5 py-0.5 text-lg leading-snug"
                style={{
                  fontFamily: "var(--site-display)",
                  background: "var(--site-primary)",
                  color: "var(--site-bg)",
                  // A ribbon with notched ends.
                  clipPath: "polygon(0 0, 100% 0, 93% 50%, 100% 100%, 0 100%, 7% 50%)",
                }}
              >
                {label}
              </p>
            ) : null}
            {s.time.trim() && (
              <p className="mt-1.5 whitespace-pre-line text-sm font-medium leading-snug">
                {s.time}
              </p>
            )}
          </div>
        );
      })}
    </div>
  );
}

/**
 * The illustrated timeline of an ornate theme: one framed row per event with a scalloped date
 * badge, an illustration, the name and a timings panel. Below ~42rem of width (phones, and the
 * builder's phone preview — it's a container query) the row stacks: badge and picture side by
 * side, then the name, then the timings.
 */
function OrnateEvents({ data, style, ornament }: Ctx & { ornament: SiteOrnament }) {
  return (
    <div className="@container mx-auto max-w-4xl">
      <Heading text={data.heading} style={style} />
      <ol className="mt-10 space-y-5 text-left">
        {(data.items ?? []).map((ev: D, i: number) => (
          <li
            key={i}
            className="relative grid grid-cols-[auto_1fr] items-center gap-x-4 gap-y-3 border p-3 pb-5 @2xl:grid-cols-[auto_5.5rem_1fr_minmax(11rem,15rem)] @2xl:p-4 @2xl:pr-8"
            style={{
              background: "color-mix(in srgb, var(--site-surface) 62%, transparent)",
              borderColor: "color-mix(in srgb, var(--site-metallic) 50%, transparent)",
              borderRadius: 20,
              boxShadow:
                "inset 0 0 0 4px color-mix(in srgb, var(--site-bg) 70%, transparent), inset 0 0 0 5px color-mix(in srgb, var(--site-metallic) 22%, transparent)",
            }}
          >
            {ev.date ? <DateBadge>{ev.date}</DateBadge> : <span aria-hidden />}
            <EventIllustration
              id={resolveEventIcon(ev.icon, ev.name)}
              className="h-16 w-16 justify-self-end @2xl:h-[5.5rem] @2xl:w-[5.5rem] @2xl:justify-self-center"
            />
            <div className="col-span-2 text-center @2xl:col-span-1">
              <h3
                className="text-[1.4rem] font-semibold leading-tight @2xl:text-[1.6rem]"
                style={{ fontFamily: "var(--site-body)" }}
              >
                {ev.name}
              </h3>
              <OrnateDivider ornament={ornament} className="mt-1.5 w-[min(150px,60%)]" />
              {ev.venue && (
                <p className="mt-1.5 text-sm" style={{ color: "var(--site-muted)" }}>
                  {ev.venue}
                </p>
              )}
              {ev.dressCode && (
                <p className="mt-0.5 text-xs" style={{ color: "var(--site-muted)" }}>
                  Dress code: {ev.dressCode}
                </p>
              )}
            </div>
            <TimingsPanel ev={ev} className="col-span-2 @2xl:col-span-1" />
            <FloralSprig
              ornament={ornament}
              className="pointer-events-none absolute -bottom-3 -right-3 w-12 @2xl:w-16"
            />
          </li>
        ))}
      </ol>
    </div>
  );
}

function EventsSection(ctx: Ctx) {
  const ornament = React.useContext(OrnamentContext);
  if (ornament !== "none") return <OrnateEvents {...ctx} ornament={ornament} />;
  const { data, style } = ctx;
  return (
    <div className="mx-auto max-w-5xl">
      <Heading text={data.heading} style={style} />
      <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {(data.items ?? []).map((ev: D, i: number) => (
          <Surface key={i} className="flex h-full flex-col text-left">
            {/* Plain themes only draw an illustration the couple picked themselves. */}
            {typeof ev.icon === "string" && ev.icon && ev.icon !== "auto" && (
              <EventIllustration
                id={resolveEventIcon(ev.icon, ev.name)}
                className="mb-3 h-12 w-12"
              />
            )}
            <div className="flex items-baseline justify-between gap-2">
              <h3 className="text-2xl font-bold" style={{ fontFamily: "var(--site-display)" }}>
                {ev.name}
              </h3>
              {ev.date && (
                <span
                  className="px-3 py-1 text-xs font-semibold"
                  style={{
                    background: "color-mix(in srgb, var(--site-primary) 16%, transparent)",
                    color: accent(style),
                    borderRadius: 999,
                  }}
                >
                  {ev.date}
                </span>
              )}
            </div>
            {/* A legacy single `time` reads as one unlabelled slot, so old cards look the same. */}
            {filledSlots(ev).map((s, j) => (
              <p key={j} className={cn(j ? "mt-1" : "mt-3", "text-sm font-medium")}>
                {s.label.trim() && (
                  <span style={{ color: "var(--site-muted)" }}>{s.label.trim()}: </span>
                )}
                {s.time}
              </p>
            ))}
            {ev.venue && (
              <p className="mt-1 text-sm" style={{ color: "var(--site-muted)" }}>
                {ev.venue}
              </p>
            )}
            {ev.dressCode && (
              <p className="mt-auto pt-4 text-xs" style={{ color: "var(--site-muted)" }}>
                Dress code: {ev.dressCode}
              </p>
            )}
          </Surface>
        ))}
      </div>
    </div>
  );
}

function ScheduleSection({ data, style }: Ctx) {
  return (
    <div className="mx-auto max-w-3xl">
      <Heading text={data.heading} style={style} />
      <div className="mt-10 space-y-8">
        {(data.days ?? []).map((day: D, i: number) => (
          <div key={i} className="text-left">
            <p className="text-xs uppercase tracking-[0.25em]" style={{ color: accent(style) }}>
              {day.label}
            </p>
            <div className="mt-4 space-y-2.5">
              {(day.items ?? []).map((it: D, j: number) => (
                <div
                  key={j}
                  className="flex items-baseline gap-4 border-b pb-2.5 text-sm"
                  style={{ borderColor: "color-mix(in srgb, var(--site-text) 10%, transparent)" }}
                >
                  <span
                    className="w-20 shrink-0 tabular-nums font-semibold"
                    style={{ color: accent(style) }}
                  >
                    {it.time}
                  </span>
                  <span>{it.title}</span>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function VenueSection({ data, style, editing }: Ctx) {
  // Without a photo the live site gets a single column rather than an empty half.
  const twoColumn = Boolean(data.image) || editing;
  return (
    <div className="mx-auto max-w-4xl">
      <Surface className="overflow-hidden p-0">
        <div className={twoColumn ? "grid md:grid-cols-2" : "grid"}>
          <div className="p-8 text-left sm:p-10">
            <Eyebrow style={style}>{data.heading}</Eyebrow>
            <h3 className="mt-3 text-3xl font-bold" style={{ fontFamily: "var(--site-display)" }}>
              {data.name}
            </h3>
            <p className="mt-1" style={{ color: "var(--site-muted)" }}>
              {data.city}
            </p>
            <p className="mt-5 text-sm leading-relaxed" style={{ color: "var(--site-muted)" }}>
              {data.address}
            </p>
            {data.note && (
              <p className="mt-3 text-xs" style={{ color: "var(--site-muted)" }}>
                {data.note}
              </p>
            )}
            {data.mapsUrl && (
              <div className="mt-7">
                <SiteButton href={data.mapsUrl}>
                  <MapPin className="h-4 w-4" /> Get directions
                </SiteButton>
              </div>
            )}
          </div>
          {data.image ? (
            <img
              src={data.image}
              alt={data.name}
              className="h-full min-h-56 w-full object-cover"
              loading="lazy"
            />
          ) : (
            <MediaPlaceholder label="Venue photo" ratio="auto" />
          )}
        </div>
      </Surface>
    </div>
  );
}

function MapSection({ data, style, editing }: Ctx) {
  const query = String(data.embedQuery ?? "").trim();
  // An unset venue ("Enter Venue") is not a place: searching for it showed a random real venue.
  const hasPlace = Boolean(query) && !isVenuePrompt(query);
  const src = `https://maps.google.com/maps?q=${encodeURIComponent(query)}&z=${data.zoom ?? 15}&output=embed`;
  return (
    <div className="mx-auto max-w-4xl">
      <Heading text={data.heading} style={style} />
      <div className="mt-8 overflow-hidden" style={{ borderRadius: 18 }}>
        {editing || !hasPlace ? (
          <MediaPlaceholder
            label={hasPlace ? `Google Map — ${query}` : "Add your venue to show the map"}
            ratio="16/9"
          />
        ) : (
          <iframe
            src={src}
            title="Venue map"
            className="h-80 w-full border-0 sm:h-96"
            loading="lazy"
            referrerPolicy="no-referrer-when-downgrade"
          />
        )}
      </div>
    </div>
  );
}

function AccommodationSection({ data, style }: Ctx) {
  return (
    <div className="mx-auto max-w-4xl">
      <Heading text={data.heading} style={style} />
      <div className="mt-10 grid gap-4 sm:grid-cols-2">
        {(data.hotels ?? []).map((h: D, i: number) => (
          <Surface key={i} className="text-left">
            <div className="flex items-start gap-3">
              <BedDouble
                className="mt-0.5 h-5 w-5 shrink-0"
                style={{ color: accent(style) }}
                aria-hidden
              />
              <div>
                <h3 className="font-bold" style={{ fontFamily: "var(--site-display)" }}>
                  {h.name}
                </h3>
                {h.note && (
                  <p className="mt-1 text-sm" style={{ color: "var(--site-muted)" }}>
                    {h.note}
                  </p>
                )}
                {(h.distance || h.phone) && (
                  <p className="mt-2 text-xs" style={{ color: "var(--site-muted)" }}>
                    {[h.distance, h.phone].filter(Boolean).join(" · ")}
                  </p>
                )}
              </div>
            </div>
          </Surface>
        ))}
      </div>
    </div>
  );
}

function TravelSection({ data, style }: Ctx) {
  return (
    <div className="mx-auto max-w-4xl">
      <Heading text={data.heading} style={style} />
      <div className="mt-10 grid gap-4 sm:grid-cols-3">
        {(data.tips ?? []).map((t: D, i: number) => (
          <Surface key={i} className="text-left">
            <Plane className="h-5 w-5" style={{ color: accent(style) }} aria-hidden />
            <h3 className="mt-3 font-bold">{t.title}</h3>
            <p className="mt-1.5 text-sm leading-relaxed" style={{ color: "var(--site-muted)" }}>
              {t.text}
            </p>
          </Surface>
        ))}
      </div>
    </div>
  );
}

function GallerySection({ data, style }: Ctx) {
  const images: string[] = data.images ?? [];
  const cells = images.length ? images : Array.from({ length: 6 }, () => "");
  return (
    <div className="mx-auto max-w-5xl">
      <Heading text={data.heading} style={style} />
      <div
        className={cn(
          "mt-10 grid gap-3",
          data.layout === "masonry" ? "sm:grid-cols-3" : "grid-cols-2 sm:grid-cols-3",
        )}
      >
        {cells.map((src, i) =>
          src ? (
            <img
              key={i}
              src={src}
              alt={`Gallery photo ${i + 1}`}
              loading="lazy"
              className="w-full object-cover"
              style={{ aspectRatio: "4/5", borderRadius: 14 }}
            />
          ) : (
            <MediaPlaceholder key={i} label={`Photo ${i + 1}`} />
          ),
        )}
      </div>
    </div>
  );
}

function VideosSection({ data, style, editing }: Ctx) {
  return (
    <div className="mx-auto max-w-4xl">
      <Heading text={data.heading} style={style} />
      <div className="mt-10 space-y-6">
        {(data.items ?? []).map((v: D, i: number) => {
          const src = v.url ? embedUrl(String(v.url)) : null;
          return (
            <div key={i}>
              {src && !editing ? (
                <iframe
                  src={src}
                  title={v.title || `Video ${i + 1}`}
                  className="aspect-video w-full border-0"
                  style={{ borderRadius: 16 }}
                  allow="accelerometer; autoplay; encrypted-media; picture-in-picture"
                  allowFullScreen
                  loading="lazy"
                />
              ) : (
                <MediaPlaceholder label={v.title || "Video"} ratio="16/9" />
              )}
              {v.title && (
                <p className="mt-2 text-sm" style={{ color: "var(--site-muted)" }}>
                  {v.title}
                </p>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function RsvpSection({ data, style, editing, slug }: Ctx) {
  const fetchGuestInfo = useServerFn(getWeddingGuestForRsvp);
  const submitRsvp = useServerFn(submitWeddingRsvp);
  const saveConsent = useServerFn(recordConsent);

  const [status, setStatus] = React.useState<"ACCEPTED" | "DECLINED" | "MAYBE">("ACCEPTED");
  const [name, setName] = React.useState("");
  const [food, setFood] = React.useState("VEG");
  const [done, setDone] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [guestId, setGuestId] = React.useState<string | null>(null);

  // Meal preference is asked as its own purpose rather than folded into the RSVP:
  // "Jain" or "vegan" can disclose religious belief, which is exactly the kind of
  // inference DPDP's specificity requirement exists to stop being collected by
  // default. When the host has not enabled the meal question there is nothing
  // optional to ask about, so the group is just the required purpose.
  const purposes = React.useMemo<ConsentPurpose[]>(
    () => (data.collectFood ? ["rsvp_processing", "dietary_preference"] : ["rsvp_processing"]),
    [data.collectFood],
  );
  const [consent, setConsent] = React.useState<ConsentState>(() => initialConsentState(purposes));
  const consentGiven = requiredConsentsGiven(purposes, consent);
  const shareFood = consent.dietary_preference === true;

  React.useEffect(() => {
    if (typeof window === "undefined") return;
    const gToken = new URLSearchParams(window.location.search).get("g");
    if (gToken) {
      setGuestId(gToken);
      fetchGuestInfo({ data: { guestId: gToken } })
        .then((res: any) => {
          if (res?.name) {
            setName(res.name);
            if (res.rsvp_status === "Going") setStatus("ACCEPTED");
            else if (res.rsvp_status === "Not Going") setStatus("DECLINED");
            else if (res.rsvp_status === "Maybe") setStatus("MAYBE");
            if (res.food_preference) setFood(res.food_preference);
          }
        })
        .catch((e) => console.warn("Failed fetching guest RSVP:", e));
    }
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (editing) return;
    if (!consentGiven) return;
    setBusy(true);
    try {
      await submitRsvp({
        data: {
          slug: slug || "",
          guestId: guestId || undefined,
          name: name,
          status: status,
          // The refusal is honoured at the point of transmission, not merely
          // recorded: an unticked meal box means the value never leaves the browser.
          foodPreference: data.collectFood && shareFood ? food : undefined,
          notes: name ? `Submitted by ${name}` : undefined,
        },
      });

      void saveConsent({
        data: {
          collectionPoint: "rsvp_public_form",
          subjectKind: "guest",
          subjectRef: guestId || slug || undefined,
          decisions: toDecisions(purposes, consent),
        },
      }).catch(() => {
        /* a guest's RSVP must not fail because the ledger did */
      });

      setDone(true);
    } catch (err) {
      console.error("RSVP submission error:", err);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-xl" id="rsvp">
      <Heading text={data.heading} style={style} />
      {data.note && (
        <p className="mx-auto mt-3 max-w-md text-sm" style={{ color: "var(--site-muted)" }}>
          {data.note}
        </p>
      )}
      {done ? (
        <Surface className="mt-8 text-center">
          <Check className="mx-auto h-8 w-8" style={{ color: accent(style) }} />
          <p className="mt-3 font-bold" style={{ fontFamily: "var(--site-display)" }}>
            Thank you!
          </p>
          <p className="mt-1 text-sm" style={{ color: "var(--site-muted)" }}>
            Your response has been recorded.
          </p>
        </Surface>
      ) : (
        <form onSubmit={submit} className="mt-8 space-y-4 text-left">
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Your name"
            aria-label="Your name"
            className="h-12 w-full border px-4 text-sm outline-none"
            style={{
              background: "var(--site-surface)",
              borderColor: "color-mix(in srgb, var(--site-text) 14%, transparent)",
              borderRadius: "var(--site-btn-radius)",
              color: "var(--site-text)",
            }}
          />
          <div className="grid grid-cols-3 gap-2">
            {(["ACCEPTED", "MAYBE", "DECLINED"] as const).map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setStatus(s)}
                aria-pressed={status === s}
                className="h-11 text-xs font-semibold uppercase tracking-wider transition-all"
                style={{
                  borderRadius: "var(--site-btn-radius)",
                  background: status === s ? "var(--site-primary)" : "var(--site-surface)",
                  color: status === s ? "var(--site-bg)" : "var(--site-muted)",
                }}
              >
                {s === "ACCEPTED" ? "Joyfully yes" : s === "MAYBE" ? "Maybe" : "Can't come"}
              </button>
            ))}
          </div>
          {data.collectFood && status !== "DECLINED" && (
            <div className="flex flex-wrap gap-2">
              {["VEG", "NON_VEG", "JAIN", "VEGAN"].map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setFood(f)}
                  aria-pressed={food === f}
                  className="px-4 py-2 text-xs font-medium"
                  style={{
                    borderRadius: 999,
                    background:
                      food === f
                        ? "color-mix(in srgb, var(--site-primary) 22%, transparent)"
                        : "var(--site-surface)",
                    color: food === f ? accent(style) : "var(--site-muted)",
                  }}
                >
                  {f.replace("_", "-").toLowerCase()}
                </button>
              ))}
              {/* Said plainly, next to the control, rather than left for the guest to
                  infer from an unticked box further down the form. */}
              {!shareFood && (
                <p className="w-full text-xs" style={{ color: "var(--site-muted)" }}>
                  Your meal choice will not be sent unless you tick the meal-preference box below.
                </p>
              )}
            </div>
          )}
          {/* Published event sites render on a host-chosen palette, so the consent
              block inherits the site's own muted/text tokens rather than assuming a
              dark theme — an unreadable consent notice is not an informed one. */}
          <div
            className="space-y-3 border-t pt-4"
            style={{ borderColor: "color-mix(in srgb, var(--site-text) 12%, transparent)" }}
          >
            <ConsentCheckboxes
              purposes={purposes}
              value={consent}
              onChange={setConsent}
              tone="site"
              idPrefix="rsvp"
            />
            <ConsentFootnote tone="site" />
          </div>
          <SiteButton type="submit" disabled={busy || !consentGiven}>
            Send RSVP
          </SiteButton>
          {data.deadline && (
            <p className="text-xs" style={{ color: "var(--site-muted)" }}>
              Kindly respond by {data.deadline}
            </p>
          )}
          {slug ? null : null}
        </form>
      )}
    </div>
  );
}

function GiftsSection({ data, style }: Ctx) {
  return (
    <div className="mx-auto max-w-xl">
      <Gift className="mx-auto h-7 w-7" style={{ color: accent(style) }} aria-hidden />
      <Heading text={data.heading} style={style} />
      {data.note && (
        <p className="mt-3 text-sm" style={{ color: "var(--site-muted)" }}>
          {data.note}
        </p>
      )}
      <div className="mt-6 flex flex-wrap justify-center gap-3">
        {(data.links ?? []).map((l: D, i: number) =>
          l.url ? (
            <a
              key={i}
              href={l.url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 border px-5 py-2.5 text-sm font-medium transition-all hover:brightness-110"
              style={{
                borderColor: accent(style),
                color: accent(style),
                borderRadius: "var(--site-btn-radius)",
              }}
            >
              <ExternalLink className="h-3.5 w-3.5" /> {l.label}
            </a>
          ) : (
            <span key={i} className="px-5 py-2.5 text-sm" style={{ color: "var(--site-muted)" }}>
              {l.label}
            </span>
          ),
        )}
      </div>
    </div>
  );
}

function UpiQrSection({ data, style, editing }: Ctx) {
  return (
    <div className="mx-auto max-w-md">
      <QrCode className="mx-auto h-7 w-7" style={{ color: accent(style) }} aria-hidden />
      <Heading text={data.heading} style={style} />
      <Surface className="mt-8 text-center">
        {data.qrImage ? (
          <img
            src={data.qrImage}
            alt={`UPI QR for ${data.upiId}`}
            className="mx-auto h-48 w-48 object-contain"
            loading="lazy"
          />
        ) : editing ? (
          <div
            className="mx-auto h-48 w-48"
            style={{
              borderRadius: 12,
              background:
                "repeating-conic-gradient(color-mix(in srgb, var(--site-text) 80%, transparent) 0% 25%, var(--site-surface) 0% 50%) 50%/16px 16px",
            }}
            aria-label="UPI QR placeholder"
          />
        ) : null}
        <p className="mt-4 font-mono text-sm font-semibold" style={{ color: accent(style) }}>
          {data.upiId}
        </p>
        {data.note && (
          <p className="mt-1 text-xs" style={{ color: "var(--site-muted)" }}>
            {data.note}
          </p>
        )}
      </Surface>
    </div>
  );
}

function BlessingsSection({ data, style }: Ctx) {
  return (
    <div className="mx-auto max-w-xl">
      <MessageCircleHeart
        className="mx-auto h-7 w-7"
        style={{ color: accent(style) }}
        aria-hidden
      />
      <Heading text={data.heading} style={style} />
      {data.note && (
        <p className="mt-3 text-sm" style={{ color: "var(--site-muted)" }}>
          {data.note}
        </p>
      )}
      <div className="mt-6">
        <SiteButton href="#blessings">Leave a blessing</SiteButton>
      </div>
    </div>
  );
}

function FaqSection({ data, style }: Ctx) {
  return (
    <div className="mx-auto max-w-2xl text-left">
      <div style={{ textAlign: style.align ?? "center" }}>
        <Heading text={data.heading} style={style} />
      </div>
      <div className="mt-8 space-y-3">
        {(data.items ?? []).map((f: D, i: number) => (
          <details
            key={i}
            className="group border px-5 py-4"
            style={{
              background: "var(--site-surface)",
              borderColor: "color-mix(in srgb, var(--site-text) 10%, transparent)",
              borderRadius: 14,
            }}
          >
            <summary className="cursor-pointer list-none text-sm font-semibold marker:hidden">
              {f.q}
            </summary>
            <p className="mt-2 text-sm leading-relaxed" style={{ color: "var(--site-muted)" }}>
              {f.a}
            </p>
          </details>
        ))}
      </div>
    </div>
  );
}

function ContactSection({ data, style }: Ctx) {
  return (
    <div className="mx-auto max-w-xl">
      <Heading text={data.heading} style={style} />
      <div className="mt-8 grid gap-3 sm:grid-cols-2">
        {(data.people ?? []).map((p: D, i: number) => (
          <Surface key={i} className="text-center">
            <p className="text-sm font-semibold">{p.name}</p>
            <a
              href={`tel:${p.phone}`}
              className="mt-1.5 inline-flex items-center gap-1.5 text-sm"
              style={{ color: accent(style) }}
            >
              <Phone className="h-3.5 w-3.5" /> {p.phone}
            </a>
          </Surface>
        ))}
      </div>
    </div>
  );
}

function FooterSection({ data, style, whiteLabelEnabled }: Ctx) {
  const ornament = React.useContext(OrnamentContext);
  const ornate = ornament !== "none";
  return (
    <div className="mx-auto max-w-xl">
      {data.hashtag && (
        <p
          className={cn("text-2xl", ornate ? "font-normal" : "font-bold")}
          style={{ fontFamily: "var(--site-display)", color: accent(style) }}
        >
          {data.hashtag}
        </p>
      )}
      {ornate && data.note ? (
        // The closing blessing, on a framed card with flowers along its top edge.
        <div
          className="relative mx-auto mt-12 max-w-sm border px-6 pb-7 pt-10"
          style={{
            background: "color-mix(in srgb, var(--site-surface) 70%, var(--site-bg))",
            borderColor: "color-mix(in srgb, var(--site-metallic) 55%, transparent)",
            borderRadius: 22,
            boxShadow:
              "inset 0 0 0 5px color-mix(in srgb, var(--site-bg) 70%, transparent), inset 0 0 0 6px color-mix(in srgb, var(--site-metallic) 25%, transparent)",
          }}
        >
          <FloralSpray
            ornament={ornament}
            className="pointer-events-none absolute -top-7 left-1/2 w-48 -translate-x-1/2"
          />
          <p
            className="text-2xl leading-snug"
            style={{ fontFamily: "var(--site-display)", color: "var(--site-primary)" }}
          >
            {data.note}
          </p>
        </div>
      ) : (
        data.note && (
          <p className="mt-3 text-sm" style={{ color: "var(--site-muted)" }}>
            {data.note}
          </p>
        )
      )}
      {(data.credit !== false || !whiteLabelEnabled) && (
        <p
          className="mt-8 text-[11px] uppercase tracking-[0.25em]"
          style={{ color: "var(--site-muted)" }}
        >
          {/* Was "Crafted with Eternal Invite" — a leftover pre-launch brand name. */}
          <a
            href={getDomainUrl("marketing")}
            target="_blank"
            rel="noopener"
            className="hover:underline"
          >
            Made with Ryzion OS
          </a>
        </p>
      )}
    </div>
  );
}

const RENDERERS: Record<string, (ctx: Ctx) => React.ReactElement> = {
  HERO: (c) => <HeroSection {...c} />,
  COUNTDOWN: (c) => <CountdownSection {...c} />,
  COUPLE: (c) => <CoupleSection {...c} />,
  STORY: (c) => <StorySection {...c} />,
  PARENTS: (c) => <ParentsSection {...c} />,
  FAMILY: (c) => <FamilySection {...c} />,
  EVENTS: (c) => <EventsSection {...c} />,
  SCHEDULE: (c) => <ScheduleSection {...c} />,
  VENUE: (c) => <VenueSection {...c} />,
  MAP: (c) => <MapSection {...c} />,
  ACCOMMODATION: (c) => <AccommodationSection {...c} />,
  TRAVEL: (c) => <TravelSection {...c} />,
  GALLERY: (c) => <GallerySection {...c} />,
  VIDEOS: (c) => <VideosSection {...c} />,
  RSVP: (c) => <RsvpSection {...c} />,
  GIFTS: (c) => <GiftsSection {...c} />,
  UPI_QR: (c) => <UpiQrSection {...c} />,
  BLESSINGS: (c) => <BlessingsSection {...c} />,
  FAQ: (c) => <FaqSection {...c} />,
  CONTACT: (c) => <ContactSection {...c} />,
  FOOTER: (c) => <FooterSection {...c} />,
};

/* ============================================================
   Public entry — one section
   ============================================================ */

export function SectionView({
  section,
  theme,
  editing,
  device,
  slug,
  whiteLabelEnabled,
}: {
  section: BuilderSection;
  theme: WebsiteTheme;
  /** Canvas mode: disables live iframes/forms, simulates device visibility. */
  editing?: boolean;
  device?: Device;
  slug?: string;
  whiteLabelEnabled?: boolean;
}) {
  const { style } = section;
  const render = RENDERERS[section.type];
  if (!render) return null;

  // Device visibility: simulated on canvas, responsive classes on the live site.
  if (editing && device) {
    if (device === "mobile" && style.hideOnMobile) return null;
    if (device !== "mobile" && style.hideOnDesktop) return null;
  }
  const responsiveCls = editing
    ? ""
    : cn(style.hideOnMobile && "max-md:hidden", style.hideOnDesktop && "md:hidden");

  const hasMediaBg = Boolean(style.backgroundImage || style.backgroundVideo);

  return (
    <section
      style={outerStyle(style)}
      className={responsiveCls}
      aria-label={section.title || section.type}
    >
      {style.backgroundVideo && (
        <video
          src={style.backgroundVideo}
          autoPlay={!editing}
          muted
          loop
          playsInline
          className="absolute inset-0 h-full w-full object-cover"
          aria-hidden
        />
      )}
      {hasMediaBg && (
        <div
          className="absolute inset-0"
          style={{ background: "#000", opacity: (style.overlayOpacity ?? 40) / 100 }}
          aria-hidden
        />
      )}
      <Animated style={style} className="relative">
        <EditingContext.Provider value={Boolean(editing)}>
          <OrnamentContext.Provider value={theme.ornament ?? "none"}>
            {render({
              data: section.data as Record<string, any>,
              style,
              theme,
              editing,
              slug,
              whiteLabelEnabled,
            })}
          </OrnamentContext.Provider>
        </EditingContext.Provider>
      </Animated>
    </section>
  );
}

/** Render a full ordered document body (visible sections only unless editing). */
export function SectionList({
  sections,
  theme,
  editing,
  device,
  slug,
  whiteLabelEnabled,
}: {
  sections: BuilderSection[];
  theme: WebsiteTheme;
  editing?: boolean;
  device?: Device;
  slug?: string;
  whiteLabelEnabled?: boolean;
}) {
  return (
    <>
      {sections
        .filter((s) => editing || s.isVisible)
        .map((s) => (
          <SectionView
            key={s.id}
            section={s}
            theme={theme}
            editing={editing}
            device={device}
            slug={slug}
            whiteLabelEnabled={whiteLabelEnabled}
          />
        ))}
    </>
  );
}
