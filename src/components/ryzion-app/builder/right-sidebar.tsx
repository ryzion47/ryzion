"use client";

import * as React from "react";
import { Plus, Trash2 } from "lucide-react";
import {
  BODY_FONTS,
  DISPLAY_FONTS,
  SECTION_ANIMATIONS,
  SECTION_META,
  SITE_EFFECTS,
  type BuilderSection,
} from "@/lib/builder-types";
import { useBuilder } from "./use-builder";
import {
  ColorControl,
  Field,
  MediaControl,
  NumberControl,
  PanelGroup,
  SelectControl,
  TextControl,
  ToggleControl,
} from "./controls";
import { cn } from "@/lib/utils";

/* ============================================================
   Dynamic content form — generated from the section's data shape
   ============================================================ */

const MULTILINE_KEYS = /(^|[A-Z_])(text|bio|note|description|address|a)$/i;
const MEDIA_KEYS = /image|qrimage|poster|photo/i;

import { getEventTypeConfig } from "@/lib/event-types";

function labelize(key: string, eventType?: string): string {
  const cfg = getEventTypeConfig(eventType);
  if (key === "nameA") return cfg.nameALabel;
  if (key === "nameB") return cfg.nameBLabel || "Partner B Name";
  if (key === "dateLabel") return cfg.dateLabel;
  if (key === "venueLine") return cfg.venueLabel;
  return key
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/[_-]/g, " ")
    .replace(/^./, (c) => c.toUpperCase());
}

function PrimitiveField({
  k,
  value,
  onChange,
}: {
  k: string;
  value: unknown;
  onChange: (v: unknown) => void;
}) {
  if (typeof value === "boolean") {
    return <ToggleControl value={value} onChange={onChange} label={labelize(k)} />;
  }
  if (typeof value === "number") {
    return (
      <Field label={labelize(k)}>
        <NumberControl value={value} onChange={onChange} min={0} max={100} />
      </Field>
    );
  }
  if (typeof value === "string" && MEDIA_KEYS.test(k)) {
    return (
      <Field label={labelize(k)}>
        <MediaControl value={value} onChange={(v) => onChange(v)} />
      </Field>
    );
  }
  if (typeof value === "string") {
    return (
      <Field label={labelize(k)}>
        <TextControl
          value={value}
          onChange={(v) => onChange(v)}
          multiline={MULTILINE_KEYS.test(k) || value.length > 90}
        />
      </Field>
    );
  }
  return null;
}

function ItemEditor({
  item,
  onChange,
}: {
  item: Record<string, unknown>;
  onChange: (item: Record<string, unknown>) => void;
}) {
  return (
    <div className="space-y-2.5">
      {Object.entries(item).map(([k, v]) => {
        if (Array.isArray(v)) {
          return (
            <ListEditor
              key={k}
              label={labelize(k)}
              items={v}
              onChange={(list) => onChange({ ...item, [k]: list })}
            />
          );
        }
        return (
          <PrimitiveField
            key={k}
            k={k}
            value={v}
            onChange={(nv) => onChange({ ...item, [k]: nv })}
          />
        );
      })}
    </div>
  );
}

function ListEditor({
  label,
  items,
  onChange,
}: {
  label: string;
  items: unknown[];
  onChange: (items: unknown[]) => void;
}) {
  const isStringList = items.every((i) => typeof i === "string");

  function addItem() {
    if (isStringList || items.length === 0) return onChange([...items, ""]);
    const template = JSON.parse(JSON.stringify(items[items.length - 1])) as Record<string, unknown>;
    for (const key of Object.keys(template)) {
      if (typeof template[key] === "string") template[key] = "";
      if (Array.isArray(template[key])) template[key] = [];
    }
    onChange([...items, template]);
  }

  return (
    <div>
      <div className="mb-2 flex items-center justify-between">
        <span className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
          {label}
        </span>
        <button
          type="button"
          onClick={addItem}
          className="flex items-center gap-1 rounded-full bg-primary/10 px-2.5 py-1 text-[11px] font-medium text-primary transition-colors hover:bg-primary/20"
        >
          <Plus className="h-3 w-3" /> Add
        </button>
      </div>
      <div className="space-y-3">
        {items.map((item, i) => (
          <div key={i} className="relative rounded-xl border border-border/60 bg-secondary/30 p-3">
            <button
              type="button"
              onClick={() => onChange(items.filter((_, j) => j !== i))}
              className="absolute right-2 top-2 rounded-md p-1 text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
              aria-label={`Remove item ${i + 1}`}
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
            {typeof item === "string" ? (
              MEDIA_KEYS.test(label) || label.toLowerCase() === "images" ? (
                <MediaControl
                  value={item}
                  onChange={(v) => onChange(items.map((x, j) => (j === i ? v : x)))}
                />
              ) : (
                <TextControl
                  value={item}
                  onChange={(v) => onChange(items.map((x, j) => (j === i ? v : x)))}
                />
              )
            ) : (
              <div className="pr-5">
                <ItemEditor
                  item={item as Record<string, unknown>}
                  onChange={(ni) => onChange(items.map((x, j) => (j === i ? ni : x)))}
                />
              </div>
            )}
          </div>
        ))}
        {items.length === 0 && (
          <p className="text-xs text-muted-foreground">No items yet — add the first one.</p>
        )}
      </div>
    </div>
  );
}

function ContentTab({ section }: { section: BuilderSection }) {
  const { dispatch } = useBuilder();
  const patch = (data: Record<string, unknown>) =>
    dispatch({ type: "patch-data", id: section.id, data });

  return (
    <div className="space-y-4 py-4">
      {Object.entries(section.data).map(([k, v]) => {
        if (Array.isArray(v)) {
          return (
            <ListEditor
              key={k}
              label={labelize(k)}
              items={v}
              onChange={(list) => patch({ [k]: list })}
            />
          );
        }
        return <PrimitiveField key={k} k={k} value={v} onChange={(nv) => patch({ [k]: nv })} />;
      })}
    </div>
  );
}

/* ============================================================
   Style tab
   ============================================================ */

function StyleTab({ section }: { section: BuilderSection }) {
  const { dispatch } = useBuilder();
  const s = section.style;
  const patch = (style: BuilderSection["style"]) =>
    dispatch({ type: "patch-style", id: section.id, style });

  return (
    <div className="pb-6">
      <PanelGroup title="Layout" defaultOpen>
        <Field label="Text align">
          <SelectControl
            value={s.align ?? "center"}
            onChange={(v) => patch({ align: v })}
            options={[
              { value: "left", label: "Left" },
              { value: "center", label: "Center" },
              { value: "right", label: "Right" },
            ]}
          />
        </Field>
        <Field label="Vertical padding">
          <NumberControl
            value={s.paddingY ?? 96}
            onChange={(v) => patch({ paddingY: v })}
            max={240}
            unit="px"
          />
        </Field>
        <Field label="Horizontal padding">
          <NumberControl
            value={s.paddingX ?? 24}
            onChange={(v) => patch({ paddingX: v })}
            max={120}
            unit="px"
          />
        </Field>
      </PanelGroup>

      <PanelGroup title="Colors">
        <Field label="Background" hint="Overrides the theme background for this section">
          <ColorControl
            value={s.background ?? ""}
            onChange={(v) => patch({ background: v || undefined })}
          />
        </Field>
        <Field
          label="Gradient"
          hint="Any CSS gradient, e.g. linear-gradient(135deg, #2b1a3a, #0f0f1e)"
        >
          <TextControl
            value={s.gradient ?? ""}
            onChange={(v) => patch({ gradient: v || undefined })}
          />
        </Field>
        <Field label="Text color">
          <ColorControl
            value={s.textColor ?? ""}
            onChange={(v) => patch({ textColor: v || undefined })}
          />
        </Field>
        <Field label="Accent color">
          <ColorControl
            value={s.accentColor ?? ""}
            onChange={(v) => patch({ accentColor: v || undefined })}
          />
        </Field>
      </PanelGroup>

      <PanelGroup title="Typography">
        <Field label="Heading font">
          <SelectControl
            value={(s.headingFont ?? "theme") as string}
            onChange={(v) => patch({ headingFont: v === "theme" ? undefined : v })}
            options={[
              { value: "theme", label: "Theme default" },
              ...DISPLAY_FONTS.map((f) => ({ value: f, label: f })),
            ]}
          />
        </Field>
        <Field label="Body font">
          <SelectControl
            value={(s.bodyFont ?? "theme") as string}
            onChange={(v) => patch({ bodyFont: v === "theme" ? undefined : v })}
            options={[
              { value: "theme", label: "Theme default" },
              ...BODY_FONTS.map((f) => ({ value: f, label: f })),
            ]}
          />
        </Field>
        <Field label="Heading size">
          <NumberControl
            value={s.headingScale ?? 100}
            onChange={(v) => patch({ headingScale: v })}
            min={60}
            max={160}
            unit="%"
          />
        </Field>
      </PanelGroup>

      <PanelGroup title="Background media">
        <Field label="Background image">
          <MediaControl
            value={s.backgroundImage ?? ""}
            onChange={(v) => patch({ backgroundImage: v || undefined })}
          />
        </Field>
        <Field label="Background video">
          <MediaControl
            value={s.backgroundVideo ?? ""}
            onChange={(v) => patch({ backgroundVideo: v || undefined })}
            accept="video/*"
          />
        </Field>
        <Field label="Overlay darkness">
          <NumberControl
            value={s.overlayOpacity ?? 40}
            onChange={(v) => patch({ overlayOpacity: v })}
            max={100}
            unit="%"
          />
        </Field>
        <ToggleControl
          value={s.parallax ?? false}
          onChange={(v) => patch({ parallax: v })}
          label="Parallax scroll"
        />
      </PanelGroup>

      <PanelGroup title="Border & shadow">
        <Field label="Border width">
          <NumberControl
            value={s.borderWidth ?? 0}
            onChange={(v) => patch({ borderWidth: v })}
            max={12}
            unit="px"
          />
        </Field>
        <Field label="Border color">
          <ColorControl
            value={s.borderColor ?? ""}
            onChange={(v) => patch({ borderColor: v || undefined })}
          />
        </Field>
        <Field label="Corner radius">
          <NumberControl
            value={s.borderRadius ?? 0}
            onChange={(v) => patch({ borderRadius: v })}
            max={64}
            unit="px"
          />
        </Field>
        <Field label="Shadow">
          <SelectControl
            value={s.shadow ?? "none"}
            onChange={(v) => patch({ shadow: v })}
            options={["none", "sm", "md", "lg", "glow"]}
          />
        </Field>
      </PanelGroup>

      <PanelGroup title="Animation">
        <Field label="Entrance">
          <SelectControl
            value={s.animation ?? "none"}
            onChange={(v) => patch({ animation: v })}
            options={SECTION_ANIMATIONS.map((a) => ({ value: a, label: labelize(a) }))}
          />
        </Field>
        <Field label="Duration">
          <NumberControl
            value={s.animationDuration ?? 0.8}
            onChange={(v) => patch({ animationDuration: v })}
            min={0.1}
            max={4}
            step={0.1}
            unit="s"
          />
        </Field>
      </PanelGroup>

      <PanelGroup title="Visibility">
        <ToggleControl
          value={section.isVisible}
          onChange={(v) =>
            dispatch({ type: "patch-section", id: section.id, patch: { isVisible: v } })
          }
          label="Show section"
        />
        <ToggleControl
          value={s.hideOnMobile ?? false}
          onChange={(v) => patch({ hideOnMobile: v })}
          label="Hide on mobile"
        />
        <ToggleControl
          value={s.hideOnDesktop ?? false}
          onChange={(v) => patch({ hideOnDesktop: v })}
          label="Hide on desktop"
        />
      </PanelGroup>
    </div>
  );
}

/* ============================================================
   Site settings (no section selected)
   ============================================================ */

function SiteSettings() {
  const { state, dispatch } = useBuilder();
  // Default here rather than optional-chaining each read below: a document can arrive
  // without settings (see applyTemplateToDocument), and musicUrl/seoDescription/ogImageUrl/
  // passcode are all read unguarded — seoTitle just threw first.
  const { theme } = state.doc;
  const settings = state.doc.settings ?? {};
  const patchTheme = (patch: Partial<typeof theme>) => dispatch({ type: "patch-theme", patch });
  const patchSettings = (patch: Partial<typeof settings>) =>
    dispatch({ type: "patch-settings", patch });
  const patchColor = (key: keyof typeof theme.colors, v: string) =>
    patchTheme({ colors: { ...theme.colors, [key]: v || theme.colors[key] } });

  return (
    <div className="pb-6">
      <PanelGroup title="Theme colors" defaultOpen>
        {(Object.keys(theme.colors) as Array<keyof typeof theme.colors>).map((key) => (
          <Field key={key} label={labelize(key)}>
            <ColorControl value={theme.colors[key]} onChange={(v) => patchColor(key, v)} />
          </Field>
        ))}
      </PanelGroup>

      <PanelGroup title="Typography & buttons">
        <Field label="Display font">
          <SelectControl
            value={theme.fonts.display}
            onChange={(v) => patchTheme({ fonts: { ...theme.fonts, display: v } })}
            options={DISPLAY_FONTS.map((f) => ({ value: f, label: f }))}
          />
        </Field>
        <Field label="Body font">
          <SelectControl
            value={theme.fonts.body}
            onChange={(v) => patchTheme({ fonts: { ...theme.fonts, body: v } })}
            options={BODY_FONTS.map((f) => ({ value: f, label: f }))}
          />
        </Field>
        <Field label="Button style">
          <SelectControl
            value={theme.buttonStyle}
            onChange={(v) => patchTheme({ buttonStyle: v })}
            options={["pill", "rounded", "sharp"]}
          />
        </Field>
      </PanelGroup>

      <PanelGroup title="Ambience">
        <Field label="Effect">
          <SelectControl
            value={theme.effect}
            onChange={(v) => patchTheme({ effect: v })}
            options={SITE_EFFECTS.map((e) => ({ value: e, label: labelize(e) }))}
          />
        </Field>
        <Field label="Background music">
          <MediaControl
            value={settings.musicUrl ?? ""}
            onChange={(v) => patchSettings({ musicUrl: v || undefined })}
            accept="audio/*"
            placeholder="https://…/song.mp3"
          />
        </Field>
      </PanelGroup>

      <PanelGroup title="SEO & sharing">
        <Field label="Page title">
          <TextControl
            value={settings.seoTitle ?? ""}
            onChange={(v) => patchSettings({ seoTitle: v || undefined })}
            placeholder="e.g. Priya & Rahul's Wedding"
          />
        </Field>
        <Field label="Description">
          <TextControl
            value={settings.seoDescription ?? ""}
            onChange={(v) => patchSettings({ seoDescription: v || undefined })}
            multiline
          />
        </Field>
        <Field label="Social share image">
          <MediaControl
            value={settings.ogImageUrl ?? ""}
            onChange={(v) => patchSettings({ ogImageUrl: v || undefined })}
          />
        </Field>
        <Field label="Favicon">
          <MediaControl
            value={theme.favicon ?? ""}
            onChange={(v) => patchTheme({ favicon: v || undefined })}
          />
        </Field>
      </PanelGroup>

      <PanelGroup title="Access">
        <Field
          label="Passcode"
          hint="Guests must enter this to view the site. Leave blank for public."
        >
          <TextControl
            value={settings.passcode ?? ""}
            onChange={(v) => patchSettings({ passcode: v || undefined })}
          />
        </Field>
      </PanelGroup>

      <PanelGroup title="Custom CSS">
        <Field label="CSS" hint="Applied to the published site. Scope with .ei-site to be safe.">
          <TextControl
            value={theme.customCss ?? ""}
            onChange={(v) => patchTheme({ customCss: v || undefined })}
            multiline
          />
        </Field>
      </PanelGroup>
    </div>
  );
}

/* ============================================================
   Panel shell
   ============================================================ */

export function RightSidebar() {
  const { state, selected, dispatch } = useBuilder();
  const [tab, setTab] = React.useState<"content" | "style">("content");

  if (state.previewing) return null;

  return (
    <aside
      className="flex w-80 shrink-0 flex-col border-l border-border/60 bg-card/60 backdrop-blur-xl"
      aria-label="Properties"
    >
      <div className="border-b border-border/60 px-4 py-3">
        {selected ? (
          <>
            <p className="text-sm font-semibold">
              {selected.title || SECTION_META[selected.type].label}
            </p>
            <p className="text-[11px] text-muted-foreground">
              {SECTION_META[selected.type].description}
            </p>
          </>
        ) : (
          <>
            <p className="text-sm font-semibold">Site settings</p>
            <p className="text-[11px] text-muted-foreground">Theme, music, SEO and access</p>
          </>
        )}
      </div>

      {selected && (
        <div
          className="grid grid-cols-2 gap-1 border-b border-border/60 p-2"
          role="tablist"
          aria-label="Property tabs"
        >
          {(["content", "style"] as const).map((t) => (
            <button
              key={t}
              role="tab"
              aria-selected={tab === t}
              onClick={() => setTab(t)}
              className={cn(
                "rounded-lg py-1.5 text-xs font-medium capitalize transition-colors",
                tab === t
                  ? "bg-primary/10 text-primary"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              {t}
            </button>
          ))}
        </div>
      )}

      <div className="flex-1 overflow-y-auto px-4">
        {selected ? (
          tab === "content" ? (
            <ContentTab key={selected.id} section={selected} />
          ) : (
            <StyleTab key={selected.id} section={selected} />
          )
        ) : (
          <SiteSettings />
        )}
      </div>

      {selected && (
        <div className="border-t border-border/60 p-3">
          <button
            onClick={() => dispatch({ type: "select", id: null })}
            className="w-full rounded-lg py-2 text-xs text-muted-foreground transition-colors hover:bg-secondary/60 hover:text-foreground"
          >
            ← Back to site settings
          </button>
        </div>
      )}
    </aside>
  );
}
