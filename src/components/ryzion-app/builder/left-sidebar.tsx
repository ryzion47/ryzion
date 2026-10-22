"use client";

import * as React from "react";
import {
  BedDouble,
  BookHeart,
  CalendarHeart,
  Check,
  Clapperboard,
  Copy,
  Eye,
  EyeOff,
  Gift,
  HelpCircle,
  Heart,
  Image as ImageIcon,
  Landmark,
  LayoutTemplate,
  Layers,
  ListOrdered,
  Loader2,
  Lock,
  MailCheck,
  MapPin,
  MessageCircleHeart,
  Palette,
  PanelBottom,
  Phone,
  Plane,
  Plus,
  QrCode,
  Sparkles,
  Timer,
  Upload,
  Users,
  UsersRound,
  type LucideIcon,
} from "lucide-react";
import {
  SECTION_META,
  SECTION_TYPES,
  THEME_PRESETS,
  templateTheme,
  canUseTemplate,
  canUseThemePreset,
  type SectionType,
} from "@/lib/builder-types";
import { toast } from "sonner";
import { useBuilder } from "./use-builder";
import { uploadBuilderAsset } from "./upload-asset";
import { cn } from "@/lib/utils";

const SECTION_ICONS: Record<string, LucideIcon> = {
  sparkles: Sparkles,
  timer: Timer,
  heart: Heart,
  "book-heart": BookHeart,
  users: Users,
  "users-round": UsersRound,
  "calendar-heart": CalendarHeart,
  "list-ordered": ListOrdered,
  landmark: Landmark,
  "map-pin": MapPin,
  "bed-double": BedDouble,
  plane: Plane,
  image: ImageIcon,
  clapperboard: Clapperboard,
  "mail-check": MailCheck,
  gift: Gift,
  "qr-code": QrCode,
  "message-heart": MessageCircleHeart,
  "help-circle": HelpCircle,
  phone: Phone,
  "panel-bottom": PanelBottom,
};

type Tab = "sections" | "outline" | "templates" | "themes" | "assets";

const TABS: Array<{ id: Tab; label: string; icon: LucideIcon }> = [
  { id: "sections", label: "Sections", icon: Plus },
  { id: "outline", label: "Page", icon: Layers },
  { id: "templates", label: "Templates", icon: LayoutTemplate },
  { id: "themes", label: "Themes", icon: Palette },
  { id: "assets", label: "Assets", icon: ImageIcon },
];

/* ---------------- Sections tab ---------------- */

import { getEventTypeConfig } from "@/lib/event-types";

function SectionsTab() {
  const { state, dispatch, eventType } = useBuilder();
  // The account's event type. This used to pass the page's SEO title, which never names one.
  const evtCfg = getEventTypeConfig(eventType);
  const supportedTypes = SECTION_TYPES.filter((t) => evtCfg.supportedSections.includes(t));

  return (
    <div className="grid grid-cols-2 gap-2 p-3">
      {supportedTypes.map((type) => {
        const meta = SECTION_META[type];
        const Icon = SECTION_ICONS[meta.icon] ?? Sparkles;
        return (
          <button
            key={type}
            onClick={() =>
              dispatch({ type: "add-section", sectionType: type, afterId: state.selectedId })
            }
            className="group flex flex-col items-start gap-2 rounded-xl border border-border/60 bg-card p-3 text-left shadow-sm transition-all hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-md"
            title={meta.description}
          >
            <Icon className="h-4 w-4 text-primary" aria-hidden />
            <span className="text-xs font-medium leading-tight">{meta.label}</span>
          </button>
        );
      })}
    </div>
  );
}

/* ---------------- Outline (page structure) tab ---------------- */

function OutlineTab() {
  const { state, dispatch } = useBuilder();
  return (
    <div className="space-y-1 p-3">
      <p className="px-1 pb-2 text-[11px] text-muted-foreground">
        One-page site · {state.doc.sections.length} sections. Click to select, drag on canvas to
        reorder.
      </p>
      {state.doc.sections.map((s, i) => (
        <div
          key={s.id}
          className={cn(
            "group flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm transition-colors",
            state.selectedId === s.id ? "bg-primary/10 text-primary" : "hover:bg-secondary/60",
          )}
        >
          <button
            onClick={() => {
              dispatch({ type: "select", id: s.id });
              // Bring it into view on the canvas; picking a section far down used to do nothing visible.
              document
                .querySelector(`[data-section-id="${CSS.escape(s.id)}"]`)
                ?.scrollIntoView({ behavior: "smooth", block: "start" });
            }}
            className="flex min-w-0 flex-1 items-center gap-2 text-left"
          >
            <span className="w-5 shrink-0 text-right text-[10px] tabular-nums text-muted-foreground">
              {i + 1}
            </span>
            <span
              className={cn(
                "truncate text-xs font-medium",
                !s.isVisible && "line-through opacity-50",
              )}
            >
              {s.title || SECTION_META[s.type].label}
            </span>
          </button>
          <button
            onClick={() =>
              dispatch({ type: "patch-section", id: s.id, patch: { isVisible: !s.isVisible } })
            }
            className="shrink-0 rounded p-1 text-muted-foreground opacity-0 transition-opacity hover:text-foreground group-hover:opacity-100"
            aria-label={s.isVisible ? "Hide section" : "Show section"}
          >
            {s.isVisible ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
          </button>
        </div>
      ))}
    </div>
  );
}

/* ---------------- Templates tab ---------------- */

function TemplatesTab() {
  const { applyTemplate, isPro, templates } = useBuilder();
  const [confirming, setConfirming] = React.useState<string | null>(null);
  return (
    <div className="space-y-2.5 p-3">
      <p className="px-1 text-[11px] text-muted-foreground">
        Applying a template switches to its layout. Anything you&apos;ve written is kept, and a
        restore point is saved first.
      </p>
      {templates.map((tpl) => {
        const theme = templateTheme(tpl);
        return (
          <div
            key={tpl.id}
            className="overflow-hidden rounded-xl border border-border/60 bg-card shadow-sm"
          >
            <div
              className="flex h-20 items-end p-3"
              style={{
                background: `linear-gradient(135deg, ${theme.colors.background}, ${theme.colors.surface} 60%, ${theme.colors.primary}33)`,
              }}
            >
              <span
                className="text-sm font-bold"
                style={{ color: theme.colors.text, fontFamily: "serif" }}
              >
                {tpl.name}
              </span>
            </div>
            <div className="flex items-center justify-between px-3 py-2">
              <span className="text-[10px] uppercase tracking-wider text-muted-foreground">
                {tpl.eventType.replace(/_/g, " ").toLowerCase()} · {tpl.sectionTypes.length}{" "}
                sections
                {tpl.isPremium ? " · premium" : ""}
              </span>
              {!canUseTemplate(tpl, isPro) ? (
                <span
                  className="inline-flex items-center gap-1 rounded-full bg-muted px-3 py-1 text-[11px] font-semibold text-muted-foreground"
                  title="Premium designs are included with Invitation Pro"
                >
                  <Lock className="h-3 w-3" /> Invitation Pro
                </span>
              ) : confirming === tpl.id ? (
                <button
                  onClick={() => {
                    void applyTemplate(tpl.id);
                    setConfirming(null);
                  }}
                  className="rounded-full bg-destructive/10 px-3 py-1 text-[11px] font-semibold text-destructive"
                >
                  Replace?
                </button>
              ) : (
                <button
                  onClick={() => setConfirming(tpl.id)}
                  className="rounded-full bg-primary/10 px-3 py-1 text-[11px] font-semibold text-primary transition-colors hover:bg-primary/20"
                >
                  Use
                </button>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

/* ---------------- Themes tab ---------------- */

function ThemesTab() {
  const { state, dispatch, isPro } = useBuilder();
  return (
    <div className="grid grid-cols-2 gap-2.5 p-3">
      {Object.values(THEME_PRESETS).map((t) => {
        const active = state.doc.theme.preset === t.preset;
        // A theme that only Premium designs use is part of Invitation Pro.
        const locked = !active && !canUseThemePreset(t.preset, isPro);
        return (
          <button
            key={t.preset}
            onClick={() =>
              !locked &&
              dispatch({
                type: "patch-theme",
                // `ornament` is optional on presets: set it explicitly so switching from an
                // ornate theme to a plain one drops the ornaments instead of keeping them.
                patch: { ...t, ornament: t.ornament, customCss: state.doc.theme.customCss },
              })
            }
            disabled={locked}
            title={locked ? "Included with Invitation Pro" : undefined}
            className={cn(
              "overflow-hidden rounded-xl border text-left shadow-sm transition-all",
              locked ? "cursor-not-allowed opacity-50" : "hover:-translate-y-0.5 hover:shadow-md",
              active ? "border-primary ring-2 ring-primary/30" : "border-border/60",
            )}
            aria-pressed={active}
          >
            <div
              className="flex h-14 items-center justify-center gap-1.5"
              style={{ background: t.colors.background }}
            >
              {[t.colors.primary, t.colors.accent, t.colors.surface].map((c, i) => (
                <span
                  key={i}
                  className="h-5 w-5 rounded-full border border-white/20"
                  style={{ background: c }}
                />
              ))}
            </div>
            <div className="flex items-center justify-between bg-card px-2.5 py-2">
              <span className="text-[11px] font-medium capitalize">
                {t.preset.replace(/-/g, " ")}
              </span>
              {active && <Check className="h-3 w-3 text-primary" />}
              {locked && (
                <Lock className="h-3 w-3 text-muted-foreground" aria-label="Invitation Pro" />
              )}
            </div>
          </button>
        );
      })}
    </div>
  );
}

/* ---------------- Assets tab ---------------- */

interface Asset {
  url: string;
  name: string;
  at: string;
}

const LEGACY_ASSETS_KEY = "ei-builder-assets";

function AssetsTab() {
  const { state, dispatch } = useBuilder();
  // Kept in the website document, so the list is the same on every device and saves with the site.
  // It used to live in this browser's localStorage only.
  const assets: Asset[] = state.doc.settings?.assets ?? [];
  const [busy, setBusy] = React.useState(false);
  const [copied, setCopied] = React.useState<string | null>(null);
  const fileRef = React.useRef<HTMLInputElement>(null);

  // One-time move of a list kept by the old per-browser version. Embedded (data:) entries are
  // left behind: they are what made documents too large to save.
  React.useEffect(() => {
    if (state.status !== "ready" || assets.length) return;
    let legacy: Asset[] = [];
    try {
      legacy = JSON.parse(localStorage.getItem(LEGACY_ASSETS_KEY) ?? "[]");
      localStorage.removeItem(LEGACY_ASSETS_KEY);
    } catch {
      return;
    }
    const keep = (Array.isArray(legacy) ? legacy : [])
      .filter((a) => typeof a?.url === "string" && !a.url.startsWith("data:"))
      .slice(0, 40);
    if (keep.length) dispatch({ type: "patch-settings", patch: { assets: keep } });
    // Runs once when the document is ready.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.status]);

  async function add(file: File) {
    setBusy(true);
    try {
      const url = await uploadBuilderAsset(file);
      const next = [{ url, name: file.name, at: new Date().toISOString() }, ...assets].slice(0, 40);
      dispatch({ type: "patch-settings", patch: { assets: next } });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Upload failed. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="p-3">
      <button
        onClick={() => fileRef.current?.click()}
        disabled={busy}
        className="flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-border bg-secondary/30 py-6 text-xs font-medium text-muted-foreground transition-colors hover:border-primary/50 hover:text-foreground disabled:opacity-50"
      >
        {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
        Upload image, video or audio
      </button>
      <input
        ref={fileRef}
        type="file"
        accept="image/*,video/*,audio/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void add(f);
          e.target.value = "";
        }}
      />
      <div className="mt-3 grid grid-cols-3 gap-2">
        {assets.map((a) => (
          <button
            key={a.url.slice(0, 64) + a.at}
            onClick={() => {
              void navigator.clipboard.writeText(a.url);
              setCopied(a.at);
              setTimeout(() => setCopied(null), 1200);
            }}
            className="group relative aspect-square overflow-hidden rounded-lg border border-border/60"
            title={`${a.name} — click to copy URL`}
          >
            {a.url.startsWith("data:image") || /\.(png|jpe?g|webp|gif|avif)(\?|$)/i.test(a.url) ? (
              <img src={a.url} alt={a.name} className="h-full w-full object-cover" />
            ) : (
              <span className="flex h-full w-full items-center justify-center bg-secondary text-[9px] text-muted-foreground">
                {a.name.split(".").pop()?.toUpperCase()}
              </span>
            )}
            <span className="absolute inset-0 flex items-center justify-center bg-black/50 opacity-0 transition-opacity group-hover:opacity-100">
              {copied === a.at ? (
                <Check className="h-4 w-4 text-white" />
              ) : (
                <Copy className="h-4 w-4 text-white" />
              )}
            </span>
          </button>
        ))}
      </div>
      {assets.length === 0 && (
        <p className="mt-3 px-1 text-[11px] text-muted-foreground">
          Photos, videos and songs you upload are stored with your website. Click any asset to copy
          its link, then paste it into a field.
        </p>
      )}
    </div>
  );
}

/* ---------------- Shell ---------------- */

export function LeftSidebar() {
  const { state } = useBuilder();
  const [tab, setTab] = React.useState<Tab>("sections");

  if (state.previewing) return null;

  return (
    <aside
      className="flex w-72 shrink-0 border-r border-border/60 bg-card/60 backdrop-blur-xl"
      aria-label="Builder library"
    >
      <div className="flex w-14 flex-col items-center gap-1 border-r border-border/60 py-3">
        {TABS.map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            aria-label={t.label}
            aria-pressed={tab === t.id}
            title={t.label}
            className={cn(
              "flex h-10 w-10 items-center justify-center rounded-xl transition-colors",
              tab === t.id
                ? "bg-primary/10 text-primary"
                : "text-muted-foreground hover:bg-secondary/60 hover:text-foreground",
            )}
          >
            <t.icon className="h-4 w-4" />
          </button>
        ))}
      </div>
      <div className="flex-1 overflow-y-auto">
        <div className="border-b border-border/60 px-4 py-3">
          <p className="text-sm font-semibold">{TABS.find((t) => t.id === tab)?.label}</p>
        </div>
        {tab === "sections" && <SectionsTab />}
        {tab === "outline" && <OutlineTab />}
        {tab === "templates" && <TemplatesTab />}
        {tab === "themes" && <ThemesTab />}
        {tab === "assets" && <AssetsTab />}
      </div>
    </aside>
  );
}
