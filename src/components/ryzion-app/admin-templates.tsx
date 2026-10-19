/**
 * Control Center → Templates. Make invitation templates without code:
 *  - "New from a website": design a site in the builder, then turn it into a template here;
 *  - "Import file": load a template .json exported from any environment;
 *  - preview, edit details, publish to the marketplace, export, delete.
 * Format and design checks: src/lib/template-format.ts. Process: docs/invitation-templates.md.
 */
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  Download,
  Eye,
  EyeOff,
  FileUp,
  LayoutTemplate,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  Trash2,
  X,
} from "lucide-react";
import { useConfirm } from "@/components/ui/confirm";
import {
  adminCreateTemplateFromSite,
  adminDeleteInvitationTemplate,
  adminImportTemplate,
  adminListInvitationTemplates,
  adminUpdateInvitationTemplate,
} from "@/lib/invitation-templates.functions";
import { toTemplateFile, type InvitationTemplateRow } from "@/lib/template-format";
import type { TemplatePreview } from "@/lib/builder-types";
import { EVENT_TYPE_CONFIGS } from "@/lib/event-types";
import { SiteShell } from "./builder/site-shell";
import { SectionList } from "./builder/section-renderer";

type Row = InvitationTemplateRow & { in_use: number };

interface Meta {
  name: string;
  eventType: string;
  isPremium: boolean;
  preview: TemplatePreview;
}

const EMPTY_META: Meta = {
  name: "",
  eventType: "WEDDING",
  isPremium: false,
  preview: { names: "", motif: "✦ ✦ ✦", tagline: "", date: "", venue: "" },
};

const EVENT_OPTIONS = Object.entries(EVENT_TYPE_CONFIGS).map(([code, c]) => ({
  code,
  label: c.label,
}));

const input =
  "w-full rounded-xl border border-white/10 bg-black/30 px-3 py-2 text-sm text-white placeholder:text-white/30 focus:border-emerald-500/50 focus:outline-none";

function Button({
  children,
  onClick,
  variant = "ghost",
  disabled,
  title,
}: {
  children: ReactNode;
  onClick?: () => void;
  variant?: "ghost" | "primary" | "danger";
  disabled?: boolean;
  title?: string;
}) {
  const v =
    variant === "primary"
      ? "border-emerald-500/50 bg-emerald-500/20 text-emerald-200 hover:bg-emerald-500/30"
      : variant === "danger"
        ? "border-rose-500/50 bg-rose-500/10 text-rose-200 hover:bg-rose-500/20"
        : "border-white/10 bg-white/5 text-white/70 hover:border-white/20 hover:text-white";
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={title}
      className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${v}`}
    >
      {children}
    </button>
  );
}

function errorText(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/** Problems come back one per line; show them as a list, not one long toast. */
function Problems({ text }: { text: string | null }) {
  if (!text) return null;
  const lines = text.split("\n").filter(Boolean);
  return (
    <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-200">
      {lines.length === 1 ? (
        lines[0]
      ) : (
        <ul className="list-disc space-y-1 pl-4">
          {lines.map((l) => (
            <li key={l}>{l}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

function MetaFields({ meta, onChange }: { meta: Meta; onChange: (m: Meta) => void }) {
  const setPreview = (k: keyof TemplatePreview, v: string) =>
    onChange({ ...meta, preview: { ...meta.preview, [k]: v } });
  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="space-y-1 text-xs text-white/60">
          Template name
          <input
            className={input}
            value={meta.name}
            maxLength={60}
            placeholder="Lotus Dawn"
            onChange={(e) => onChange({ ...meta, name: e.target.value })}
          />
        </label>
        <label className="space-y-1 text-xs text-white/60">
          Event type (marketplace filter)
          <select
            className={input}
            value={meta.eventType}
            onChange={(e) => onChange({ ...meta, eventType: e.target.value })}
          >
            {EVENT_OPTIONS.map((o) => (
              <option key={o.code} value={o.code}>
                {o.label}
              </option>
            ))}
          </select>
        </label>
      </div>
      <label className="flex items-center gap-2 text-xs text-white/70">
        <input
          type="checkbox"
          checked={meta.isPremium}
          onChange={(e) => onChange({ ...meta, isPremium: e.target.checked })}
        />
        Premium — only Invitation Pro customers can use it
      </label>
      <div className="space-y-2 rounded-2xl border border-white/10 p-3">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-white/40">
          Marketplace card (sample text, never shown on a customer's site)
        </p>
        <div className="grid gap-2 sm:grid-cols-2">
          {(
            [
              ["names", "Names", "Asha & Rohan"],
              ["motif", "Motif", "✦ ✦ ✦"],
              ["tagline", "Tagline", "Together with their families"],
              ["date", "Date", "12 · 12 · 2026"],
              ["venue", "Venue", "Udaipur"],
            ] as const
          ).map(([k, label, ph]) => (
            <label key={k} className="space-y-1 text-xs text-white/60">
              {label}
              <input
                className={input}
                value={meta.preview[k]}
                placeholder={ph}
                onChange={(e) => setPreview(k, e.target.value)}
              />
            </label>
          ))}
        </div>
      </div>
    </div>
  );
}

function metaComplete(m: Meta): boolean {
  return m.name.trim().length >= 2 && Object.values(m.preview).every((v) => v.trim().length > 0);
}

function downloadTemplate(row: InvitationTemplateRow) {
  const blob = new Blob([JSON.stringify(toTemplateFile(row), null, 2)], {
    type: "application/json",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${row.id}.ryzion-template.json`;
  a.click();
  URL.revokeObjectURL(url);
}

function TemplatePreviewModal({ row, onClose }: { row: Row; onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-black/80 backdrop-blur" role="dialog">
      <div className="flex items-center justify-between border-b border-white/10 bg-[#0b1120] px-4 py-3">
        <span className="text-sm font-semibold text-white">
          Preview · {row.name} <span className="text-white/40">(sample content)</span>
        </span>
        <Button onClick={onClose}>
          <X className="h-3.5 w-3.5" /> Close
        </Button>
      </div>
      <div className="flex-1 overflow-y-auto">
        <SiteShell document={{ theme: row.theme, settings: {} }} disableEffects>
          <SectionList sections={row.sections} theme={row.theme} slug="template-preview" />
        </SiteShell>
      </div>
    </div>
  );
}

export function AdminTemplatesPanel() {
  const confirm = useConfirm();
  const queryClient = useQueryClient();
  const listFn = useServerFn(adminListInvitationTemplates);
  const fromSiteFn = useServerFn(adminCreateTemplateFromSite);
  const importFn = useServerFn(adminImportTemplate);
  const updateFn = useServerFn(adminUpdateInvitationTemplate);
  const deleteFn = useServerFn(adminDeleteInvitationTemplate);

  const [rows, setRows] = useState<Row[]>([]);
  const [ready, setReady] = useState(true);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);

  const [mode, setMode] = useState<null | "site" | "edit">(null);
  const [editing, setEditing] = useState<Row | null>(null);
  const [slug, setSlug] = useState("");
  const [meta, setMeta] = useState<Meta>(EMPTY_META);
  const [problems, setProblems] = useState<string | null>(null);
  const [previewing, setPreviewing] = useState<Row | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await listFn();
      setReady(res.ready);
      setRows(res.templates as Row[]);
    } catch (err) {
      toast.error(errorText(err));
    } finally {
      setLoading(false);
    }
  }, [listFn]);

  useEffect(() => {
    void load();
  }, [load]);

  /** Refresh this list and the catalogue the builder / marketplace read. */
  async function changed() {
    await load();
    void queryClient.invalidateQueries({ queryKey: ["invitation-template-catalog"] });
  }

  function closeForm() {
    setMode(null);
    setEditing(null);
    setProblems(null);
    setMeta(EMPTY_META);
    setSlug("");
  }

  async function createFromSite() {
    setBusy("form");
    setProblems(null);
    try {
      await fromSiteFn({ data: { ...meta, slug: slug.trim().replace(/^\/+/, "") } });
      toast.success("Template created as a draft. Preview it, then publish.");
      closeForm();
      await changed();
    } catch (err) {
      setProblems(errorText(err));
    } finally {
      setBusy(null);
    }
  }

  async function saveEdit() {
    if (!editing) return;
    setBusy("form");
    setProblems(null);
    try {
      await updateFn({ data: { id: editing.id, ...meta } });
      toast.success("Template updated");
      closeForm();
      await changed();
    } catch (err) {
      setProblems(errorText(err));
    } finally {
      setBusy(null);
    }
  }

  async function importFile(file: File) {
    setBusy("import");
    setProblems(null);
    try {
      const text = await file.text();
      await importFn({ data: { file: text } });
      toast.success(`Imported "${file.name}" as a draft`);
      await changed();
    } catch (err) {
      setMode(null);
      setProblems(errorText(err));
    } finally {
      setBusy(null);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  async function setStatus(row: Row, status: "draft" | "published") {
    setBusy(row.id);
    try {
      await updateFn({ data: { id: row.id, status } });
      toast.success(
        status === "published"
          ? `${row.name} is live in the marketplace`
          : `${row.name} unpublished`,
      );
      await changed();
    } catch (err) {
      toast.error(errorText(err));
    } finally {
      setBusy(null);
    }
  }

  async function remove(row: Row) {
    const ok = await confirm({
      title: `Delete "${row.name}"?`,
      description: "Export it first if you might want it back. This can't be undone.",
      confirmLabel: "Delete",
      destructive: true,
    });
    if (!ok) return;
    setBusy(row.id);
    try {
      await deleteFn({ data: { id: row.id } });
      toast.success("Template deleted");
      await changed();
    } catch (err) {
      toast.error(errorText(err));
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col items-start justify-between gap-4 border-b border-white/10 pb-4 sm:flex-row sm:items-center">
        <div>
          <h2 className="flex items-center gap-2 text-xl font-bold text-white">
            <LayoutTemplate className="h-5 w-5 text-emerald-400" /> Invitation Templates
          </h2>
          <p className="mt-1 max-w-2xl text-xs text-white/50">
            Design a website in the builder, turn it into a template here, preview it, then publish
            it to the marketplace. Export a template to move it between environments (dev → testing
            → prod) and import it there.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button onClick={load}>
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} /> Refresh
          </Button>
          <Button onClick={() => fileRef.current?.click()} disabled={!ready || busy === "import"}>
            {busy === "import" ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <FileUp className="h-3.5 w-3.5" />
            )}
            Import file
          </Button>
          <Button
            variant="primary"
            disabled={!ready}
            onClick={() => {
              closeForm();
              setMode("site");
            }}
          >
            <Plus className="h-3.5 w-3.5" /> New from a website
          </Button>
          <input
            ref={fileRef}
            type="file"
            accept="application/json,.json"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void importFile(f);
            }}
          />
        </div>
      </div>

      {!ready && (
        <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm text-amber-200">
          Templates aren't set up on this environment yet. Run the migration{" "}
          <code className="font-mono">20261019150000_invitation_templates.sql</code> in the Supabase
          SQL editor, then refresh.
        </div>
      )}

      {!mode && <Problems text={problems} />}

      {mode && (
        <div className="space-y-4 rounded-3xl border border-white/10 bg-white/[0.03] p-6">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-white">
              {mode === "site" ? "New template from a website" : `Edit “${editing?.name}”`}
            </h3>
            <Button onClick={closeForm}>
              <X className="h-3.5 w-3.5" />
            </Button>
          </div>
          {mode === "site" && (
            <label className="block space-y-1 text-xs text-white/60">
              Website URL name — the part after invitation.ryzionos.com/
              <input
                className={input}
                value={slug}
                placeholder="asha-rohan"
                onChange={(e) => setSlug(e.target.value)}
              />
              <span className="block text-[11px] text-white/40">
                Its current design and content become the template. Customers who pick it get this
                layout and sample text, with their own names, date and venue filled in. Use a site
                you designed for this (not a customer's), so no one's real details end up as sample
                content.
              </span>
            </label>
          )}
          <MetaFields meta={meta} onChange={setMeta} />
          <Problems text={problems} />
          <div className="flex justify-end gap-2">
            <Button onClick={closeForm}>Cancel</Button>
            <Button
              variant="primary"
              disabled={busy === "form" || !metaComplete(meta) || (mode === "site" && !slug.trim())}
              onClick={mode === "site" ? createFromSite : saveEdit}
            >
              {busy === "form" && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              {mode === "site" ? "Create draft" : "Save"}
            </Button>
          </div>
        </div>
      )}

      {ready && !rows.length && !loading && (
        <p className="rounded-2xl border border-dashed border-white/10 p-8 text-center text-sm text-white/40">
          No custom templates yet. The built-in designs are always available; templates you add here
          appear next to them.
        </p>
      )}

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {rows.map((row) => {
          const c = row.theme.colors;
          const live = row.status === "published";
          return (
            <div
              key={row.id}
              className="flex flex-col overflow-hidden rounded-3xl border border-white/10 bg-white/[0.03]"
            >
              <div
                className="flex h-32 flex-col items-center justify-center gap-1 p-4 text-center"
                style={{
                  background: `linear-gradient(135deg, ${c.background}, ${c.surface})`,
                  color: c.text,
                }}
              >
                <span className="text-[11px]" style={{ color: c.primary }}>
                  {row.preview.motif}
                </span>
                <span
                  className="text-xl font-bold"
                  style={{ fontFamily: `'${row.theme.fonts.display}', serif`, color: c.primary }}
                >
                  {row.preview.names}
                </span>
                <span className="text-[11px] opacity-80">{row.preview.date}</span>
              </div>
              <div className="flex flex-1 flex-col gap-3 p-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-semibold text-white">{row.name}</p>
                    <p className="text-[11px] text-white/40">
                      {EVENT_TYPE_CONFIGS[row.event_type as keyof typeof EVENT_TYPE_CONFIGS]
                        ?.label ?? row.event_type}{" "}
                      · {row.sections.length} sections
                      {row.is_premium ? " · Premium" : ""}
                      {row.in_use ? ` · used by ${row.in_use}` : ""}
                    </p>
                  </div>
                  <span
                    className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                      live ? "bg-emerald-500/20 text-emerald-300" : "bg-white/10 text-white/50"
                    }`}
                  >
                    {live ? "Live" : "Draft"}
                  </span>
                </div>
                <div className="mt-auto flex flex-wrap gap-2">
                  <Button onClick={() => setPreviewing(row)}>
                    <Eye className="h-3.5 w-3.5" /> Preview
                  </Button>
                  <Button
                    variant={live ? "ghost" : "primary"}
                    disabled={busy === row.id}
                    onClick={() => setStatus(row, live ? "draft" : "published")}
                  >
                    {live ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                    {live ? "Unpublish" : "Publish"}
                  </Button>
                  <Button
                    onClick={() => {
                      setProblems(null);
                      setEditing(row);
                      setMeta({
                        name: row.name,
                        eventType: row.event_type,
                        isPremium: row.is_premium,
                        preview: row.preview,
                      });
                      setMode("edit");
                    }}
                  >
                    <Pencil className="h-3.5 w-3.5" /> Edit
                  </Button>
                  <Button onClick={() => downloadTemplate(row)} title="Download as .json">
                    <Download className="h-3.5 w-3.5" /> Export
                  </Button>
                  <Button
                    variant="danger"
                    disabled={busy === row.id || row.in_use > 0}
                    title={
                      row.in_use
                        ? "Websites use this template — unpublish it instead"
                        : "Delete template"
                    }
                    onClick={() => remove(row)}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {previewing && <TemplatePreviewModal row={previewing} onClose={() => setPreviewing(null)} />}
    </div>
  );
}
