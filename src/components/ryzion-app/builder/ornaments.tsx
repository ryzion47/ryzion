"use client";

/**
 * Ornate invitation artwork — floral corners, the arched title frame, dividers, hanging
 * lanterns / marigold garlands, date badges and the event illustrations.
 *
 * Everything is inline SVG coloured only through the theme's CSS variables, so one drawing works
 * on any palette and nothing is fetched from another host (the CSP only allows Google Fonts).
 * The tints below are mixed from those variables; a theme switches the whole layer on with
 * `theme.ornament` (see SITE_ORNAMENTS in builder-types.ts).
 */
import * as React from "react";
import type { EventIconId, SiteOrnament } from "@/lib/builder-types";
import { cn } from "@/lib/utils";

/* ============================================================
   Palette — derived from the theme tokens, set on the site shell
   ============================================================ */

export const ORNAMENT_VARS: React.CSSProperties = {
  ["--orn-petal" as string]: "color-mix(in srgb, var(--site-primary) 55%, var(--site-bg))",
  ["--orn-petal-soft" as string]: "color-mix(in srgb, var(--site-primary) 24%, var(--site-bg))",
  ["--orn-leaf" as string]: "var(--site-accent)",
  ["--orn-leaf-soft" as string]: "color-mix(in srgb, var(--site-accent) 58%, var(--site-bg))",
  ["--orn-metal" as string]: "var(--site-metallic)",
  ["--orn-metal-deep" as string]: "color-mix(in srgb, var(--site-metallic) 72%, var(--site-text))",
  ["--orn-metal-soft" as string]: "color-mix(in srgb, var(--site-metallic) 42%, var(--site-bg))",
  ["--orn-glow" as string]: "color-mix(in srgb, var(--site-metallic) 22%, var(--site-bg))",
  ["--orn-haldi" as string]: "color-mix(in srgb, var(--site-metallic) 62%, var(--site-bg))",
  ["--orn-marigold" as string]: "color-mix(in srgb, var(--site-primary) 55%, var(--site-metallic))",
  ["--orn-frame" as string]: "color-mix(in srgb, var(--site-surface) 45%, var(--site-bg))",
};

const P = "var(--site-primary)";
const PETAL = "var(--orn-petal)";
const PETAL_SOFT = "var(--orn-petal-soft)";
const LEAF = "var(--orn-leaf)";
const LEAF_SOFT = "var(--orn-leaf-soft)";
const METAL = "var(--orn-metal)";
const METAL_DEEP = "var(--orn-metal-deep)";
const METAL_SOFT = "var(--orn-metal-soft)";
const GLOW = "var(--orn-glow)";
const HALDI = "var(--orn-haldi)";
const MARIGOLD = "var(--orn-marigold)";
const BG = "var(--site-bg)";

/** Which flower a style draws. */
const flowerOf = (o: SiteOrnament) => (o === "marigold-toran" ? "marigold" : "rose");

/** Ornate artwork is decoration: hidden from assistive tech, never in the way of a click. */
const decor = { "aria-hidden": true, focusable: "false" } as const;

/* ============================================================
   Botanical atoms (drawn at a ~20-unit radius, then placed)
   ============================================================ */

function Rose({ x, y, s = 1, r = 0 }: { x: number; y: number; s?: number; r?: number }) {
  return (
    <g transform={`translate(${x} ${y}) rotate(${r}) scale(${s})`}>
      {[0, 72, 144, 216, 288].map((a) => (
        <ellipse
          key={a}
          cx={0}
          cy={-11}
          rx={11}
          ry={10}
          transform={`rotate(${a})`}
          fill={PETAL_SOFT}
          stroke={PETAL}
          strokeWidth={0.7}
        />
      ))}
      <circle r={12.5} fill={PETAL} />
      <path
        d="M-8 1 C -8 -8 7 -9 8 -1 C 9 6 0 9 -3.5 4.5 C -6.5 0.5 -1 -4.5 2.5 -2 C 4.5 0 2.5 3.5 0 2.5"
        fill="none"
        stroke={P}
        strokeWidth={1.5}
        strokeLinecap="round"
      />
      <path d="M-12 4 C -8 12 8 12 12 4" fill="none" stroke={P} strokeWidth={1} opacity={0.6} />
    </g>
  );
}

function Marigold({ x, y, s = 1, r = 0 }: { x: number; y: number; s?: number; r?: number }) {
  const ring = (n: number, dist: number, rad: number, fill: string, off = 0) =>
    Array.from({ length: n }, (_, i) => {
      const a = ((i * 360) / n + off) * (Math.PI / 180);
      return (
        <circle
          key={`${dist}-${i}`}
          cx={Math.cos(a) * dist}
          cy={Math.sin(a) * dist}
          r={rad}
          fill={fill}
        />
      );
    });
  return (
    <g transform={`translate(${x} ${y}) rotate(${r}) scale(${s})`}>
      {ring(14, 14, 6.5, P)}
      {ring(11, 9.5, 5.6, MARIGOLD, 12)}
      {ring(7, 4.8, 4.4, HALDI, 25)}
      <circle r={2.6} fill={METAL_DEEP} />
    </g>
  );
}

function Blossom({ x, y, s = 1, soft }: { x: number; y: number; s?: number; soft?: boolean }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      {[0, 72, 144, 216, 288].map((a) => (
        <circle
          key={a}
          cx={0}
          cy={-4.6}
          r={4.3}
          transform={`rotate(${a})`}
          fill={soft ? PETAL_SOFT : PETAL}
        />
      ))}
      <circle r={2.2} fill={METAL} />
    </g>
  );
}

function Leaf({
  x,
  y,
  len,
  angle,
  soft,
}: {
  x: number;
  y: number;
  len: number;
  angle: number;
  soft?: boolean;
}) {
  const w = len * 0.32;
  return (
    <g transform={`translate(${x} ${y}) rotate(${angle})`}>
      <path
        d={`M0 0 C ${len * 0.3} ${-w} ${len * 0.75} ${-w * 0.9} ${len} 0 C ${len * 0.75} ${w * 0.9} ${len * 0.3} ${w} 0 0 Z`}
        fill={soft ? LEAF_SOFT : LEAF}
      />
      <path d={`M1 0 L ${len * 0.9} 0`} stroke={soft ? LEAF : LEAF_SOFT} strokeWidth={0.7} />
    </g>
  );
}

function Bud({ x, y, angle }: { x: number; y: number; angle: number }) {
  return (
    <g transform={`translate(${x} ${y}) rotate(${angle})`}>
      <ellipse cx={0} cy={-5} rx={3.6} ry={6} fill={PETAL} />
      <path d="M-4 0 Q0 -5 4 0 Q0 3 -4 0 Z" fill={LEAF} />
    </g>
  );
}

function Flower(props: { x: number; y: number; s?: number; r?: number; kind: string }) {
  return props.kind === "marigold" ? <Marigold {...props} /> : <Rose {...props} />;
}

function Heart({ x, y, s = 1, fill = P }: { x: number; y: number; s?: number; fill?: string }) {
  return (
    <path
      transform={`translate(${x} ${y}) scale(${s})`}
      d="M0 4.5 C -6.5 -0.5 -5.5 -6.5 -2.7 -6.5 C -1.1 -6.5 0 -5.3 0 -4.2 C 0 -5.3 1.1 -6.5 2.7 -6.5 C 5.5 -6.5 6.5 -0.5 0 4.5 Z"
      fill={fill}
    />
  );
}

function Diamond({ x, y, s = 1 }: { x: number; y: number; s?: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <path d="M0 -6 L5 0 L0 6 L-5 0 Z" fill={P} />
      <path d="M0 -2.6 L2.2 0 L0 2.6 L-2.2 0 Z" fill={METAL_SOFT} />
    </g>
  );
}

/* ============================================================
   Page-level pieces
   ============================================================ */

/** A cluster of flowers and leaves tucked into a corner (drawn for the top-left; flip to place). */
export function FloralCorner({
  ornament,
  className,
  style,
}: {
  ornament: SiteOrnament;
  className?: string;
  style?: React.CSSProperties;
}) {
  const kind = flowerOf(ornament);
  return (
    <svg viewBox="0 0 200 200" className={className} style={style} {...decor}>
      <path d="M30 30 C 80 52 125 36 178 52" fill="none" stroke={LEAF} strokeWidth={1.2} />
      <path d="M30 30 C 52 80 36 125 52 178" fill="none" stroke={LEAF} strokeWidth={1.2} />
      <Leaf x={22} y={6} len={44} angle={8} />
      <Leaf x={6} y={22} len={42} angle={80} />
      <Leaf x={62} y={22} len={34} angle={-14} soft />
      <Leaf x={22} y={62} len={34} angle={104} soft />
      <Leaf x={100} y={42} len={28} angle={20} />
      <Leaf x={42} y={100} len={28} angle={70} />
      <Leaf x={70} y={64} len={26} angle={40} soft />
      <Leaf x={140} y={44} len={22} angle={-25} soft />
      <Leaf x={44} y={140} len={22} angle={115} soft />
      <Flower kind={kind} x={36} y={36} s={1.55} r={10} />
      <Flower kind={kind} x={88} y={24} s={1.05} r={-20} />
      <Flower kind={kind} x={24} y={88} s={1.05} r={30} />
      <Blossom x={66} y={66} s={1.1} />
      <Blossom x={124} y={22} s={0.9} soft />
      <Blossom x={22} y={124} s={0.9} soft />
      <Blossom x={176} y={52} s={0.7} />
      <Blossom x={52} y={176} s={0.7} />
      <Bud x={152} y={36} angle={70} />
      <Bud x={36} y={152} angle={160} />
    </svg>
  );
}

/** A brass hanging lantern with a candle glowing inside. */
export function Lantern({ className, style }: { className?: string; style?: React.CSSProperties }) {
  const id = React.useId().replace(/:/g, "");
  return (
    <svg viewBox="0 0 60 172" className={className} style={style} {...decor}>
      <defs>
        <radialGradient id={`lg${id}`} cx="50%" cy="58%" r="60%">
          <stop offset="0%" stopColor={BG} />
          <stop offset="55%" stopColor={GLOW} />
          <stop offset="100%" stopColor={METAL_SOFT} />
        </radialGradient>
      </defs>
      <line x1={30} y1={0} x2={30} y2={40} stroke={METAL} strokeWidth={1.4} strokeDasharray="3 2" />
      <circle cx={30} cy={42} r={3} fill="none" stroke={METAL} strokeWidth={1.4} />
      <path d="M22 58 Q30 42 38 58 Z" fill={METAL} stroke={METAL_DEEP} strokeWidth={0.6} />
      <path d="M13 66 L47 66 L40 56 L20 56 Z" fill={METAL} stroke={METAL_DEEP} strokeWidth={0.6} />
      <path
        d="M16 66 L44 66 L48 80 L48 118 L44 130 L16 130 L12 118 L12 80 Z"
        fill={METAL}
        stroke={METAL_DEEP}
        strokeWidth={0.8}
      />
      <path
        d="M19 72 L41 72 L43 82 L43 116 L41 124 L19 124 L17 116 L17 82 Z"
        fill={`url(#lg${id})`}
      />
      <path d="M19 86 Q30 72 41 86" fill="none" stroke={METAL} strokeWidth={1.3} />
      <line x1={30} y1={72} x2={30} y2={124} stroke={METAL} strokeWidth={1.1} opacity={0.75} />
      <line x1={23.5} y1={74} x2={23.5} y2={124} stroke={METAL} strokeWidth={0.7} opacity={0.5} />
      <line x1={36.5} y1={74} x2={36.5} y2={124} stroke={METAL} strokeWidth={0.7} opacity={0.5} />
      <rect
        x={27}
        y={106}
        width={6}
        height={12}
        rx={1}
        fill={BG}
        stroke={METAL_SOFT}
        strokeWidth={0.6}
      />
      <ellipse cx={30} cy={100} rx={3.2} ry={6} fill={HALDI} />
      <ellipse cx={30} cy={101.5} rx={1.4} ry={3} fill={BG} />
      <path
        d="M12 130 L48 130 L42 140 L18 140 Z"
        fill={METAL}
        stroke={METAL_DEEP}
        strokeWidth={0.6}
      />
      <path d="M24 140 L36 140 L30 152 Z" fill={METAL_DEEP} />
      <line x1={30} y1={152} x2={30} y2={164} stroke={P} strokeWidth={1.2} />
      <circle cx={30} cy={166} r={3} fill={P} />
    </svg>
  );
}

/** A string of marigolds ending in a temple bell — the hanging piece of the marigold style. */
export function BellGarland({
  className,
  style,
}: {
  className?: string;
  style?: React.CSSProperties;
}) {
  return (
    <svg viewBox="0 0 40 172" className={className} style={style} {...decor}>
      <line x1={20} y1={0} x2={20} y2={118} stroke={LEAF} strokeWidth={1} />
      {Array.from({ length: 9 }, (_, i) => (
        <circle key={i} cx={20} cy={8 + i * 12.5} r={5.4} fill={i % 2 ? MARIGOLD : P} />
      ))}
      <Leaf x={20} y={112} len={14} angle={140} />
      <Leaf x={20} y={112} len={14} angle={40} />
      <path
        d="M10 144 Q10 121 20 119 Q30 121 30 144 L34 151 L6 151 Z"
        fill={METAL}
        stroke={METAL_DEEP}
        strokeWidth={0.8}
      />
      <path d="M14 140 Q14 127 20 125" fill="none" stroke={BG} strokeWidth={1.2} opacity={0.6} />
      <circle cx={20} cy={156} r={3.4} fill={METAL_DEEP} />
      <line x1={20} y1={159} x2={20} y2={168} stroke={P} strokeWidth={1.2} />
    </svg>
  );
}

/** One swag of a marigold toran (door garland); tiles across the top of the page. */
function ToranSwag() {
  const pts = Array.from({ length: 7 }, (_, i) => {
    const t = (i + 0.5) / 7;
    // Quadratic sag from (0,6) through (40,30) to (80,6).
    return { x: 80 * t, y: 6 + 48 * t * (1 - t) };
  });
  return (
    <svg viewBox="0 0 80 60" className="h-auto w-20 shrink-0" {...decor}>
      <path d="M0 6 Q40 54 80 6" fill="none" stroke={LEAF} strokeWidth={1} />
      {pts.map((p, i) => (
        <circle key={i} cx={p.x} cy={p.y} r={5.6} fill={i % 2 ? MARIGOLD : P} />
      ))}
      <Leaf x={40} y={32} len={20} angle={95} />
      <Leaf x={40} y={32} len={16} angle={70} soft />
      <Leaf x={40} y={32} len={16} angle={120} soft />
      <circle cx={0} cy={6} r={4} fill={METAL} />
    </svg>
  );
}

export function Toran({ className }: { className?: string }) {
  return (
    <div className={cn("flex overflow-hidden", className)} aria-hidden>
      {Array.from({ length: 24 }, (_, i) => (
        <ToranSwag key={i} />
      ))}
    </div>
  );
}

/**
 * The ornate page frame: flower corners at the top and bottom, a soft wash, and — for the
 * marigold style — a toran across the top. Absolutely placed behind the sections.
 */
export function PageOrnaments({ ornament }: { ornament: SiteOrnament }) {
  const corner = "pointer-events-none absolute w-[26%] min-w-[104px] max-w-[230px]";
  return (
    <div className="pointer-events-none absolute inset-0" aria-hidden>
      <div
        className="absolute inset-0"
        style={{
          background:
            "radial-gradient(ellipse at 50% 0%, color-mix(in srgb, var(--site-primary) 9%, transparent), transparent 60%), radial-gradient(ellipse at 50% 100%, color-mix(in srgb, var(--site-primary) 8%, transparent), transparent 55%)",
        }}
      />
      {ornament === "marigold-toran" && <Toran className="absolute inset-x-0 top-0" />}
      <FloralCorner ornament={ornament} className={cn(corner, "left-0 top-0")} />
      <FloralCorner
        ornament={ornament}
        className={cn(corner, "right-0 top-0")}
        style={{ transform: "scaleX(-1)" }}
      />
      <FloralCorner
        ornament={ornament}
        className={cn(corner, "bottom-0 left-0")}
        style={{ transform: "scaleY(-1)" }}
      />
      <FloralCorner
        ornament={ornament}
        className={cn(corner, "bottom-0 right-0")}
        style={{ transform: "scale(-1, -1)" }}
      />
    </div>
  );
}

/**
 * The two hanging pieces either side of the hero (lanterns, or marigold bell garlands). `top` is
 * a pixel offset so they can hang from the very top of the section, above its padding. Must sit
 * inside an `@container`.
 */
export function HangingPair({ ornament, top = 0 }: { ornament: SiteOrnament; top?: number }) {
  const Piece = ornament === "marigold-toran" ? BellGarland : Lantern;
  const cls =
    "pointer-events-none absolute h-auto w-[30px] origin-top @md:w-[44px] @3xl:w-[56px] motion-safe:animate-orn-sway";
  return (
    <>
      <Piece className={cn(cls, "left-[1%] @3xl:left-0")} style={{ top }} />
      <Piece
        className={cn(cls, "right-[1%] @3xl:right-0")}
        style={{ top, animationDelay: "-3s" }}
      />
    </>
  );
}

/* ============================================================
   Frames, dividers, badges
   ============================================================ */

/** Ornamental rule with a heart (roses) or a diamond (marigold) at its centre. */
export function OrnateDivider({
  ornament,
  className,
}: {
  ornament: SiteOrnament;
  className?: string;
}) {
  const half = (
    <g>
      <path d="M106 12 H72" stroke={METAL} strokeWidth={1.2} />
      <path
        d="M72 12 C 62 12 58 4.5 51 6.5 C 45.5 8 47 15 52.5 14 C 56 13.2 55.5 9.5 52.5 9.5"
        fill="none"
        stroke={METAL}
        strokeWidth={1.2}
        strokeLinecap="round"
      />
      <path d="M47 12 H12" stroke={METAL} strokeWidth={0.9} />
      <circle cx={7} cy={12} r={1.8} fill={METAL} />
      <circle cx={92} cy={7} r={1.2} fill={METAL_SOFT} />
      <circle cx={92} cy={17} r={1.2} fill={METAL_SOFT} />
    </g>
  );
  return (
    <svg
      viewBox="0 0 240 24"
      className={cn("mx-auto block h-auto w-[min(240px,70%)]", className)}
      {...decor}
    >
      {half}
      <g transform="translate(240 0) scale(-1 1)">{half}</g>
      {ornament === "marigold-toran" ? (
        <Diamond x={120} y={12} s={1.1} />
      ) : (
        <Heart x={120} y={13} s={1.25} />
      )}
    </svg>
  );
}

/** Crown of the arched title frame (an ogee arch with stepped shoulders). */
const ARCH_PATH =
  "M1 120 V74 Q1 62 13 62 H52 Q64 62 70 52 C80 36 96 34 116 34 H150 C170 34 180 22 186 12 Q193 2 200 2 Q207 2 214 12 C220 22 230 34 250 34 H284 C304 34 320 36 330 52 Q336 62 348 62 H387 Q399 62 399 74 V120";

/**
 * The arched frame around the hero title. The crown keeps its proportions as the width changes
 * (so it never stretches out of shape on a phone); the sides and base are plain borders lined up
 * with it, with an inner rule inset by the same 2% the crown's inner line uses.
 */
export function ArchFrame({
  ornament,
  children,
  className,
}: {
  ornament: SiteOrnament;
  children: React.ReactNode;
  className?: string;
}) {
  const kind = flowerOf(ornament);
  return (
    <div className={cn("relative mx-auto w-full", className)}>
      <svg viewBox="0 0 400 120" className="block h-auto w-full" {...decor}>
        <path d={`${ARCH_PATH} Z`} fill="var(--orn-frame)" />
        <path
          d={ARCH_PATH}
          fill="none"
          stroke={METAL}
          strokeWidth={1.5}
          vectorEffect="non-scaling-stroke"
        />
        <path
          d={ARCH_PATH}
          transform="translate(8 9) scale(0.96 1)"
          fill="none"
          stroke={METAL_SOFT}
          strokeWidth={1}
          vectorEffect="non-scaling-stroke"
        />
        {kind === "marigold" ? (
          <>
            <Marigold x={200} y={32} s={0.55} />
            <Marigold x={176} y={44} s={0.35} />
            <Marigold x={224} y={44} s={0.35} />
          </>
        ) : (
          <>
            <Heart x={200} y={30} s={1.5} />
            <Blossom x={180} y={44} s={0.55} soft />
            <Blossom x={220} y={44} s={0.55} soft />
          </>
        )}
        <circle cx={116} cy={46} r={1.6} fill={METAL_SOFT} />
        <circle cx={284} cy={46} r={1.6} fill={METAL_SOFT} />
      </svg>
      <div
        className="relative -mt-px px-[7%] pb-10 pt-1"
        style={{
          background: "var(--orn-frame)",
          borderLeft: "1.5px solid var(--orn-metal)",
          borderRight: "1.5px solid var(--orn-metal)",
          borderBottom: "1.5px solid var(--orn-metal)",
          borderRadius: "0 0 14px 14px",
        }}
      >
        <div
          className="pointer-events-none absolute bottom-[9px] left-[2%] right-[2%] top-0"
          style={{
            borderLeft: "1px solid var(--orn-metal-soft)",
            borderRight: "1px solid var(--orn-metal-soft)",
            borderBottom: "1px solid var(--orn-metal-soft)",
            borderRadius: "0 0 10px 10px",
          }}
          aria-hidden
        />
        <div className="relative">{children}</div>
      </div>
    </div>
  );
}

/** The scalloped ticket-shaped date badge of an ornate event row. */
export function DateBadge({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "relative flex h-[4.5rem] w-[7.25rem] shrink-0 flex-col items-center justify-center px-3 text-center",
        className,
      )}
    >
      <svg
        viewBox="0 0 120 76"
        preserveAspectRatio="none"
        className="absolute inset-0 h-full w-full"
        {...decor}
      >
        <path
          d="M12 0 H108 A12 12 0 0 0 120 12 V64 A12 12 0 0 0 108 76 H12 A12 12 0 0 0 0 64 V12 A12 12 0 0 0 12 0 Z"
          fill={P}
        />
        <path
          d="M15 5 H105 A10 10 0 0 0 115 15 V61 A10 10 0 0 0 105 71 H15 A10 10 0 0 0 5 61 V15 A10 10 0 0 0 15 5 Z"
          fill="none"
          stroke={METAL_SOFT}
          strokeWidth={1}
          strokeDasharray="3 2"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
      <span
        className="relative text-[1.05rem] font-semibold leading-tight tabular-nums"
        style={{ color: "var(--site-bg)" }}
      >
        {children}
      </span>
      <svg viewBox="-8 -8 16 14" className="relative mt-1 h-2.5 w-3" {...decor}>
        <Heart x={0} y={0} fill="var(--site-bg)" />
      </svg>
    </div>
  );
}

/** A small flower sprig tucked into the corner of a card. */
export function FloralSprig({
  ornament,
  className,
  style,
}: {
  ornament: SiteOrnament;
  className?: string;
  style?: React.CSSProperties;
}) {
  const kind = flowerOf(ornament);
  return (
    <svg viewBox="0 0 70 70" className={className} style={style} {...decor}>
      <path d="M64 66 C 50 50 40 34 38 12" fill="none" stroke={LEAF} strokeWidth={1} />
      <Leaf x={52} y={52} len={16} angle={-150} />
      <Leaf x={44} y={36} len={14} angle={-30} soft />
      <Leaf x={40} y={22} len={12} angle={-160} soft />
      <Flower kind={kind} x={56} y={58} s={0.55} />
      {kind === "marigold" ? (
        <Marigold x={38} y={14} s={0.3} />
      ) : (
        <Blossom x={38} y={14} s={0.7} soft />
      )}
      <Blossom x={46} y={42} s={0.5} />
    </svg>
  );
}

/** A horizontal spray of flowers that sits on the top edge of the closing blessing card. */
export function FloralSpray({
  ornament,
  className,
}: {
  ornament: SiteOrnament;
  className?: string;
}) {
  const kind = flowerOf(ornament);
  return (
    <svg viewBox="0 0 180 50" className={className} {...decor}>
      <Leaf x={72} y={28} len={34} angle={190} />
      <Leaf x={108} y={28} len={34} angle={-10} />
      <Leaf x={70} y={30} len={24} angle={160} soft />
      <Leaf x={110} y={30} len={24} angle={20} soft />
      <Blossom x={40} y={30} s={0.7} soft />
      <Blossom x={140} y={30} s={0.7} soft />
      <Flower kind={kind} x={66} y={28} s={0.6} r={-15} />
      <Flower kind={kind} x={114} y={28} s={0.6} r={15} />
      <Flower kind={kind} x={90} y={24} s={0.85} />
    </svg>
  );
}

/* ============================================================
   Event illustrations (64 × 64)
   ============================================================ */

const ICONS: Record<EventIconId, React.ReactNode> = {
  "haldi-bowl": (
    <>
      <path d="M37 6 L44 9.5 L33 34 L27.5 31 Z" fill={METAL_DEEP} />
      <circle cx={41} cy={8} r={3.6} fill={METAL} />
      <path d="M9 31 H55 C55 46 45 54 32 54 C19 54 9 46 9 31 Z" fill={METAL} />
      <ellipse cx={32} cy={31} rx={23} ry={5} fill={METAL_DEEP} />
      <ellipse cx={32} cy={31} rx={20} ry={3.8} fill={HALDI} />
      <path d="M15 37 C17 45 23 49 29 50" fill="none" stroke={BG} strokeWidth={1.6} opacity={0.5} />
      <path d="M24 54 H40 L43 59 H21 Z" fill={METAL_DEEP} />
      <Marigold x={10} y={53} s={0.36} />
      <Blossom x={19} y={58} s={0.55} />
      <Leaf x={6} y={58} len={10} angle={160} />
    </>
  ),
  "haldi-pot": (
    <>
      <path d="M21 20 C21 11 43 11 43 20 Z" fill={HALDI} />
      <ellipse cx={32} cy={20.5} rx={13} ry={3.5} fill={METAL} />
      <rect x={24} y={21} width={16} height={6} fill={METAL_DEEP} />
      <path d="M20 26 C7 34 9 54 24 58 H40 C55 54 57 34 44 26 Z" fill={METAL} />
      <path d="M13 40 C23 45 41 45 51 40" fill="none" stroke={METAL_DEEP} strokeWidth={1.6} />
      {[18, 25, 32, 39, 46].map((x) => (
        <circle key={x} cx={x} cy={48} r={1.2} fill={METAL_DEEP} />
      ))}
      <path
        d="M43 25 C52 27 57 35 55 50 L48.5 52 C49.5 42 47.5 34 41.5 29.5 Z"
        fill={PETAL}
        stroke={P}
        strokeWidth={0.7}
      />
      <path
        d="M49 52 L49 55 M51.5 51.5 L51.5 54.5 M54 50.5 L54 53.5"
        stroke={P}
        strokeWidth={0.8}
      />
      <Blossom x={12} y={56} s={0.6} />
      <Marigold x={20} y={60} s={0.28} />
    </>
  ),
  mandap: (
    <>
      <line x1={32} y1={3} x2={32} y2={10} stroke={METAL} strokeWidth={1.4} />
      <circle cx={32} cy={3.5} r={2.2} fill={METAL} />
      <path d="M7 24 C11 9 53 9 57 24 Z" fill={PETAL} stroke={P} strokeWidth={0.7} />
      <path
        d="M20 23 C22 14 28 11 32 11 C36 11 42 14 44 23"
        fill="none"
        stroke={P}
        strokeWidth={0.7}
        opacity={0.6}
      />
      <rect x={5} y={23} width={54} height={5} rx={2} fill={P} />
      {[9, 16, 23, 30, 37, 44, 51, 57].map((x, i) => (
        <circle key={x} cx={x} cy={30} r={2} fill={i % 2 ? METAL : PETAL_SOFT} />
      ))}
      <rect x={8} y={28} width={4} height={28} fill={METAL} />
      <rect x={52} y={28} width={4} height={28} fill={METAL} />
      <path d="M12 28 C18 40 16 48 12 56 H20 C22 46 22 36 19 28 Z" fill={PETAL_SOFT} />
      <path d="M52 28 C46 40 48 48 52 56 H44 C42 46 42 36 45 28 Z" fill={PETAL_SOFT} />
      <rect x={26} y={38} width={12} height={8} rx={3} fill={METAL} />
      <rect x={23} y={45} width={18} height={8} rx={2} fill={METAL_DEEP} />
      <rect x={3} y={56} width={58} height={4} rx={2} fill={PETAL} />
      <Blossom x={8} y={57} s={0.5} soft />
      <Blossom x={56} y={57} s={0.5} soft />
    </>
  ),
  rings: (
    <>
      <circle cx={24} cy={37} r={13} fill="none" stroke={METAL} strokeWidth={5} />
      <circle cx={24} cy={37} r={13} fill="none" stroke={BG} strokeWidth={1} opacity={0.45} />
      <circle cx={40} cy={37} r={13} fill="none" stroke={METAL_DEEP} strokeWidth={5} />
      <circle cx={40} cy={37} r={13} fill="none" stroke={METAL_SOFT} strokeWidth={1} />
      <path d="M19 21 L24 15.5 L29 21 L24 26 Z" fill={BG} stroke={METAL_DEEP} strokeWidth={1} />
      <path
        d="M50 10 L51.5 14 L55.5 15.5 L51.5 17 L50 21 L48.5 17 L44.5 15.5 L48.5 14 Z"
        fill={P}
      />
      <path
        d="M10 12 L11 14.5 L13.5 15.5 L11 16.5 L10 19 L9 16.5 L6.5 15.5 L9 14.5 Z"
        fill={METAL}
      />
      <Blossom x={14} y={56} s={0.55} soft />
      <Blossom x={50} y={56} s={0.55} />
      <Leaf x={22} y={58} len={10} angle={-10} />
    </>
  ),
  dome: (
    <>
      <rect x={30.5} y={13} width={3} height={6} fill={METAL_DEEP} />
      <circle cx={32} cy={12} r={3.6} fill={METAL} stroke={METAL_DEEP} strokeWidth={0.6} />
      <path
        d="M9 44 C9 26 21 18 32 18 C43 18 55 26 55 44 Z"
        fill={METAL}
        stroke={METAL_DEEP}
        strokeWidth={0.7}
      />
      <path d="M17 38 C17 30 23 24 30 23" fill="none" stroke={BG} strokeWidth={2} opacity={0.55} />
      <path d="M9 40 H55" stroke={METAL_DEEP} strokeWidth={1} />
      <ellipse cx={32} cy={46} rx={27} ry={4} fill={METAL_DEEP} />
      <Leaf x={8} y={53} len={12} angle={170} />
      <Leaf x={56} y={53} len={12} angle={10} />
      <Rose x={14} y={52} s={0.36} />
      <Blossom x={24} y={54} s={0.55} soft />
      <Rose x={34} y={54} s={0.34} />
      <Blossom x={43} y={54} s={0.55} soft />
      <Rose x={52} y={52} s={0.34} />
    </>
  ),
  mehendi: (
    <>
      <path d="M17 13 C21 7 29 5 33 9 L47 52 L43 55 Z" fill={LEAF} />
      <path d="M19 15 C22 10 28 9 31 11" fill="none" stroke={LEAF_SOFT} strokeWidth={1.2} />
      <path d="M22 26 L36 21" stroke={METAL} strokeWidth={2.4} />
      <path d="M43 55 L47 52 L49 58 Z" fill={METAL_DEEP} />
      <path
        d="M8 52 C12 41 24 45 20 52 C17 57 11 56 12 51 C13 48 17 49 16 52"
        fill="none"
        stroke={LEAF}
        strokeWidth={1.3}
        strokeLinecap="round"
      />
      {[
        [9, 40],
        [14, 36],
        [21, 38],
        [27, 46],
      ].map(([x, y]) => (
        <circle key={`${x}-${y}`} cx={x} cy={y} r={1.3} fill={LEAF} />
      ))}
      <Leaf x={50} y={30} len={12} angle={-60} soft />
      <Blossom x={54} y={22} s={0.6} />
      <Blossom x={30} y={58} s={0.5} soft />
    </>
  ),
  music: (
    <>
      <path
        d="M12 30 H52 C54.5 36 54.5 45 52 51 H12 C9.5 45 9.5 36 12 30 Z"
        fill={PETAL}
        stroke={P}
        strokeWidth={0.7}
      />
      <ellipse cx={12} cy={40.5} rx={4} ry={10.5} fill={METAL} />
      <ellipse cx={52} cy={40.5} rx={4} ry={10.5} fill={METAL} />
      <path
        d="M15 31 L20 50 L26 31 L32 50 L38 31 L44 50 L49 31"
        fill="none"
        stroke={METAL_DEEP}
        strokeWidth={1}
      />
      <path d="M40 6 V19" stroke={LEAF} strokeWidth={1.6} />
      <path d="M40 6 L49 9 V13 L40 10" fill={LEAF} />
      <ellipse cx={37.5} cy={19.5} rx={3.2} ry={2.4} fill={LEAF} />
      <path d="M22 10 V20" stroke={P} strokeWidth={1.4} />
      <ellipse cx={19.8} cy={20.5} rx={2.8} ry={2.1} fill={P} />
      <Blossom x={32} y={57} s={0.6} soft />
    </>
  ),
  diya: (
    <>
      <path d="M32 12 C39 21 39 30 32 34 C25 30 25 21 32 12 Z" fill={HALDI} />
      <path d="M32 21 C35 25 35 29.5 32 31.5 C29 29.5 29 25 32 21 Z" fill={P} />
      <path d="M9 40 C13 53 51 53 55 40 Z" fill={METAL} stroke={METAL_DEEP} strokeWidth={0.7} />
      <ellipse cx={32} cy={40} rx={23} ry={4} fill={METAL_DEEP} />
      <path d="M53 38 C57 36 59 34 61 31 L56 41 Z" fill={METAL} />
      {[18, 25, 32, 39, 46].map((x) => (
        <circle key={x} cx={x} cy={46} r={1.3} fill={METAL_DEEP} />
      ))}
      <Blossom x={10} y={56} s={0.55} />
      <Marigold x={20} y={58} s={0.26} />
      <Blossom x={54} y={56} s={0.55} soft />
    </>
  ),
  crescent: (
    <>
      <path
        d="M38 8 A24 24 0 1 0 56 46 A19 19 0 1 1 38 8 Z"
        fill={METAL}
        stroke={METAL_DEEP}
        strokeWidth={0.7}
      />
      <path
        d="M46 18 L48.2 23.4 L54 23.8 L49.6 27.5 L51 33.2 L46 30.1 L41 33.2 L42.4 27.5 L38 23.8 L43.8 23.4 Z"
        fill={P}
      />
      <circle cx={56} cy={12} r={1.5} fill={METAL} />
      <circle cx={10} cy={14} r={1.2} fill={P} />
      <Blossom x={12} y={56} s={0.55} soft />
      <Leaf x={18} y={58} len={10} angle={-15} />
    </>
  ),
  cake: (
    <>
      <rect x={31} y={10} width={2.4} height={9} fill={METAL} />
      <ellipse cx={32.2} cy={7.5} rx={2.2} ry={3.4} fill={HALDI} />
      <rect x={19} y={19} width={26} height={15} rx={3} fill={PETAL} />
      <path
        d="M19 23 Q22 27 25 23 Q28 27 31 23 Q34 27 37 23 Q40 27 43 23 Q45 25 45 23 V22 H19 Z"
        fill={BG}
        opacity={0.7}
      />
      <rect
        x={13}
        y={33}
        width={38}
        height={19}
        rx={3}
        fill={PETAL_SOFT}
        stroke={PETAL}
        strokeWidth={0.7}
      />
      {[19, 26, 33, 40, 46].map((x) => (
        <circle key={x} cx={x} cy={43} r={1.5} fill={P} />
      ))}
      <ellipse cx={32} cy={53} rx={25} ry={3.4} fill={METAL} />
      <Blossom x={20} y={33} s={0.45} />
      <Blossom x={44} y={33} s={0.45} />
    </>
  ),
  calendar: (
    <>
      <rect x={10} y={14} width={44} height={40} rx={5} fill={BG} stroke={METAL} strokeWidth={2} />
      <path d="M10 19 A5 5 0 0 1 15 14 H49 A5 5 0 0 1 54 19 V25 H10 Z" fill={P} />
      <rect x={19} y={9} width={3.4} height={10} rx={1.5} fill={METAL_DEEP} />
      <rect x={41.6} y={9} width={3.4} height={10} rx={1.5} fill={METAL_DEEP} />
      <Heart x={32} y={40} s={1.6} />
      <Blossom x={50} y={52} s={0.55} soft />
    </>
  ),
};

export function EventIllustration({ id, className }: { id: EventIconId; className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={className} {...decor}>
      {ICONS[id]}
    </svg>
  );
}
