import { useEffect, useMemo, useState } from "react";
import { motion } from "motion/react";
import { useServerFn } from "@tanstack/react-start";
import { Layout, useIsStaff } from "./shell";
import { listInvites, createInvite, updateInvite, deleteInvite } from "@/lib/invites.functions";
import {
  Sparkles,
  Send,
  Eye,
  Copy,
  Plus,
  Trash2,
  Loader2,
  Save,
  ExternalLink,
  Lock,
} from "lucide-react";
import { getClientLead } from "@/lib/crm.functions";
import { toast } from "sonner";
import { useConfirm } from "@/components/ui/confirm";

type Invite = {
  id: string;
  couple_a: string;
  couple_b: string;
  wedding_date: string | null;
  venue: string;
  template: string;
  rsvp_slug: string;
  recipient_count: number;
  channels: { whatsapp: boolean; email: boolean; sms: boolean; print: boolean };
  status: string;
  updated_at: string;
};

const TEMPLATES = [
  {
    key: "marigold",
    name: "Marigold",
    tint: "from-amber-300 via-orange-300 to-rose-400",
    font: "Instrument Serif",
  },
  {
    key: "midnight",
    name: "Midnight",
    tint: "from-indigo-500 via-violet-500 to-fuchsia-500",
    font: "Fraunces",
  },
  {
    key: "coastal",
    name: "Coastal",
    tint: "from-sky-300 via-teal-300 to-emerald-400",
    font: "Playfair",
  },
  {
    key: "ivory",
    name: "Ivory",
    tint: "from-stone-100 via-amber-50 to-rose-50",
    font: "Cormorant",
  },
];

function fmtDate(d: string | null) {
  if (!d) return "Date TBD";
  return new Date(d).toLocaleDateString("en-IN", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}
function fmtDMY(d: string | null) {
  if (!d) return "· · ·";
  const dt = new Date(d);
  return `${String(dt.getDate()).padStart(2, "0")} · ${String(dt.getMonth() + 1).padStart(2, "0")} · ${String(dt.getFullYear()).slice(2)}`;
}

export function InvitesPage() {
  const confirm = useConfirm();
  const isStaff = useIsStaff();
  const list = useServerFn(listInvites);
  const create = useServerFn(createInvite);
  const update = useServerFn(updateInvite);
  const del = useServerFn(deleteInvite);

  const [invites, setInvites] = useState<Invite[] | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [showNew, setShowNew] = useState(false);

  const [newForm, setNewForm] = useState({
    couple_a: "",
    couple_b: "",
    wedding_date: "",
    venue: "",
  });

  const getLeadFn = useServerFn(getClientLead);
  const [clientLead, setClientLead] = useState<any>(null);
  const [loadingLead, setLoadingLead] = useState(true);

  useEffect(() => {
    getLeadFn()
      .then((res) => {
        setClientLead(res);
      })
      .catch(() => {})
      .finally(() => setLoadingLead(false));
  }, []);

  const isLocked = clientLead && !clientLead.is_features_unlocked;

  async function refresh(selectId?: string) {
    const rows = (await list()) as unknown as Invite[];
    setInvites(rows);
    if (selectId) setActiveId(selectId);
    else if (!activeId && rows[0]) setActiveId(rows[0].id);
  }

  useEffect(() => {
    refresh();
  }, []);

  const active = useMemo(
    () => invites?.find((i) => i.id === activeId) ?? null,
    [invites, activeId],
  );
  const template = TEMPLATES.find((t) => t.key === active?.template) ?? TEMPLATES[0];

  async function patch(fields: Partial<Invite>) {
    if (isLocked) {
      toast.error("Premium features locked");
      return;
    }
    if (!active) return;
    setInvites((rows) => rows?.map((r) => (r.id === active.id ? { ...r, ...fields } : r)) ?? null);
    setSaving(true);
    try {
      await update({ data: { id: active.id, ...(fields as any) } });
    } finally {
      setSaving(false);
    }
  }

  async function handleCreate() {
    if (isLocked) {
      toast.error("Premium features locked");
      return;
    }
    if (!newForm.couple_a.trim() || !newForm.couple_b.trim()) return;
    const row = (await create({
      data: {
        couple_a: newForm.couple_a.trim(),
        couple_b: newForm.couple_b.trim(),
        wedding_date: newForm.wedding_date || null,
        venue: newForm.venue,
      },
    })) as unknown as Invite;
    setShowNew(false);
    setNewForm({ couple_a: "", couple_b: "", wedding_date: "", venue: "" });
    await refresh(row.id);
  }

  async function handleDelete() {
    if (isLocked) {
      toast.error("Premium features locked");
      return;
    }
    if (!active) return;
    if (
      !(await confirm({
        title: `Delete invitation for ${active.couple_a} × ${active.couple_b}?`,
        confirmLabel: "Delete",
        destructive: true,
      }))
    )
      return;
    await del({ data: { id: active.id } });
    setActiveId(null);
    await refresh();
  }

  const enabledCount = active ? Object.values(active.channels).filter(Boolean).length : 0;

  return (
    <Layout activePath="/app/invites" breadcrumb={["Studio", "Invitation Builder"]}>
      {isLocked && (
        <div className="mb-6 rounded-2xl border border-amber-500/25 bg-amber-500/10 p-5 backdrop-blur flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <Lock className="h-5 w-5 text-amber-400 shrink-0 mt-0.5" />
            <div>
              <h4 className="text-sm font-semibold text-white/95">
                Premium Invitation Features Locked
              </h4>
              <p className="text-xs text-white/50 mt-0.5">
                Unlock self-service invitations, RSVP management, and website builder publishing for
                ₹999 on your Client Portal.
              </p>
            </div>
          </div>
          <a
            href="/app/client-portal"
            className="px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-black font-semibold text-xs transition shrink-0"
          >
            Unlock Now
          </a>
        </div>
      )}

      <div className="mb-6 flex items-end justify-between">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight">Invitation Builder</h1>
          <p className="mt-1 text-xs text-white/50">
            {active
              ? `${active.couple_a} × ${active.couple_b} · ${active.status} · ${saving ? "Saving…" : "Autosaved"}`
              : "No invitation selected"}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            disabled={isLocked}
            onClick={() => setShowNew(true)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs disabled:opacity-40"
          >
            <Plus className="h-3.5 w-3.5" />
            New
          </button>
          {active && (
            <>
              <a
                href={`https://ryzionos.com/i/${active.rsvp_slug}`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs"
              >
                <Eye className="h-3.5 w-3.5" />
                Preview
              </a>
              {!isStaff && (
                <button
                  disabled={isLocked}
                  onClick={handleDelete}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-200 disabled:opacity-40"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Delete
                </button>
              )}
              <button
                disabled={isLocked}
                onClick={() => patch({ status: "sent" })}
                className="inline-flex items-center gap-1.5 rounded-xl bg-white px-3 py-2 text-xs font-medium text-black disabled:opacity-40"
              >
                <Send className="h-3.5 w-3.5" />
                Send to {active.recipient_count}
              </button>
            </>
          )}
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-[260px_1fr_280px]">
        {/* Sidebar list */}
        <div className="space-y-4">
          <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4 backdrop-blur-xl">
            <div className="mb-3 flex items-center justify-between text-[11px] uppercase tracking-widest text-white/40">
              <span>Invitations</span>
              <span>{invites?.length ?? 0}</span>
            </div>
            {invites === null ? (
              <div className="flex justify-center py-6">
                <Loader2 className="h-4 w-4 animate-spin text-white/40" />
              </div>
            ) : invites.length === 0 ? (
              <button
                onClick={() => setShowNew(true)}
                className="w-full rounded-xl border border-dashed border-white/15 p-4 text-center text-xs text-white/50 hover:border-[var(--op-brand)]/40"
              >
                No invitations yet. Create one.
              </button>
            ) : (
              <div className="space-y-1.5">
                {invites.map((inv) => {
                  const t = TEMPLATES.find((x) => x.key === inv.template) ?? TEMPLATES[0];
                  return (
                    <button
                      key={inv.id}
                      onClick={() => setActiveId(inv.id)}
                      className={`flex w-full items-center gap-3 rounded-xl border p-2 text-left transition ${inv.id === activeId ? "border-[var(--op-brand)]/40 bg-[var(--op-brand)]/5" : "border-white/5 bg-white/[0.02] hover:border-white/20"}`}
                    >
                      <div
                        className={`h-12 w-9 flex-shrink-0 rounded-md bg-gradient-to-br ${t.tint}`}
                      />
                      <div className="min-w-0">
                        <div className="truncate text-xs font-medium">
                          {inv.couple_a} × {inv.couple_b}
                        </div>
                        <div className="text-[10px] text-white/40">{fmtDate(inv.wedding_date)}</div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {active && (
            <div
              className={`rounded-2xl border border-white/10 bg-white/[0.03] p-4 backdrop-blur-xl ${isLocked ? "pointer-events-none opacity-50" : ""}`}
            >
              <div className="mb-3 text-[11px] uppercase tracking-widest text-white/40">
                Template
              </div>
              <div className="grid grid-cols-2 gap-2">
                {TEMPLATES.map((t) => (
                  <button
                    key={t.key}
                    disabled={isLocked}
                    onClick={() => patch({ template: t.key })}
                    className={`rounded-lg border p-2 text-left ${t.key === active.template ? "border-[var(--op-brand)]/50" : "border-white/5 hover:border-white/20"} disabled:opacity-50`}
                  >
                    <div className={`h-8 w-full rounded bg-gradient-to-br ${t.tint}`} />
                    <div className="mt-1 text-[10px]">{t.name}</div>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Preview */}
        <div className="rounded-3xl border border-white/10 bg-white/[0.02] p-6 backdrop-blur-xl">
          {active ? (
            <div className="mx-auto max-w-[420px]">
              <motion.div
                key={active.id + active.template}
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                className={`relative overflow-hidden rounded-3xl bg-gradient-to-br ${template.tint} p-10 text-center text-black shadow-2xl`}
              >
                <div className="absolute inset-x-6 top-6 flex justify-between text-[10px] tracking-[0.3em] text-black/50">
                  <span>SAVE THE DATE</span>
                  <span>{fmtDMY(active.wedding_date)}</span>
                </div>
                <div className="mx-auto mt-14 h-16 w-16 rounded-full bg-black/10" />
                <div className="mt-6 text-[11px] tracking-[0.4em] text-black/50">
                  WITH THE BLESSINGS OF FAMILIES
                </div>
                <h1
                  className="mt-4 text-5xl leading-tight"
                  style={{ fontFamily: `'${template.font}', serif` }}
                >
                  {active.couple_a || "—"}
                  <br />
                  <span className="italic text-black/60">&</span>
                  <br />
                  {active.couple_b || "—"}
                </h1>
                <div className="mt-8 space-y-1 text-xs text-black/70">
                  <div>{fmtDate(active.wedding_date)}</div>
                  <div>{active.venue || "Venue TBD"}</div>
                </div>
                <div className="mt-8 inline-flex items-center gap-2 rounded-full border border-black/20 px-4 py-1.5 text-[10px] tracking-widest">
                  RSVP · ryzionos.com/i/{active.rsvp_slug || "…"}
                </div>
                <div className="pointer-events-none absolute -bottom-8 -right-8 h-40 w-40 rounded-full bg-white/40 blur-3xl" />
              </motion.div>
            </div>
          ) : (
            <div className="flex h-[420px] items-center justify-center text-sm text-white/40">
              Select or create an invitation to begin.
            </div>
          )}
        </div>

        {/* Right rail — editor */}
        <div className="space-y-4">
          {active ? (
            <>
              <div
                className={`rounded-2xl border border-white/10 bg-white/[0.03] p-4 backdrop-blur-xl ${isLocked ? "pointer-events-none opacity-50" : ""}`}
              >
                <div className="mb-3 flex items-center gap-2 text-[11px] uppercase tracking-widest text-white/40">
                  <Save className="h-3 w-3" />
                  Details
                </div>
                <div className="space-y-3 text-xs">
                  <div className="grid grid-cols-2 gap-2">
                    <Field
                      label="Partner A"
                      value={active.couple_a}
                      disabled={isLocked}
                      onCommit={(v) => patch({ couple_a: v })}
                    />
                    <Field
                      label="Partner B"
                      value={active.couple_b}
                      disabled={isLocked}
                      onCommit={(v) => patch({ couple_b: v })}
                    />
                  </div>
                  <div>
                    <label className="text-[10px] uppercase tracking-widest text-white/40">
                      Wedding date
                    </label>
                    <input
                      type="date"
                      value={active.wedding_date ?? ""}
                      disabled={isLocked}
                      onChange={(e) => patch({ wedding_date: e.target.value || null })}
                      className="mt-1 w-full rounded-lg border border-white/10 bg-white/5 px-2 py-1.5 text-xs outline-none focus:border-[var(--op-brand)]/50 disabled:opacity-50"
                    />
                  </div>
                  <Field
                    label="Venue"
                    value={active.venue}
                    disabled={isLocked}
                    onCommit={(v) => patch({ venue: v })}
                  />
                  <Field
                    label="RSVP slug"
                    value={active.rsvp_slug}
                    disabled={isLocked}
                    onCommit={(v) => patch({ rsvp_slug: v })}
                    prefix="ryzionos.com/i/"
                  />
                  <div>
                    <label className="text-[10px] uppercase tracking-widest text-white/40">
                      Recipients
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={active.recipient_count}
                      disabled={isLocked}
                      onChange={(e) => patch({ recipient_count: Number(e.target.value) || 0 })}
                      className="mt-1 w-full rounded-lg border border-white/10 bg-white/5 px-2 py-1.5 text-xs outline-none focus:border-[var(--op-brand)]/50 disabled:opacity-50"
                    />
                  </div>
                </div>
              </div>

              <div
                className={`rounded-2xl border border-white/10 bg-white/[0.03] p-4 backdrop-blur-xl ${isLocked ? "pointer-events-none opacity-50" : ""}`}
              >
                <div className="mb-3 flex items-center justify-between text-[11px] uppercase tracking-widest text-white/40">
                  <span>Delivery</span>
                  <span>
                    {enabledCount} channel{enabledCount === 1 ? "" : "s"}
                  </span>
                </div>
                <div className="space-y-2 text-xs">
                  {(
                    [
                      ["whatsapp", "WhatsApp"],
                      ["email", "Email"],
                      ["sms", "SMS"],
                      ["print", "Printed PDF"],
                    ] as const
                  ).map(([k, label]) => {
                    const on = active.channels[k];
                    return (
                      <button
                        key={k}
                        disabled={isLocked}
                        onClick={() => patch({ channels: { ...active.channels, [k]: !on } })}
                        className="flex w-full items-center justify-between rounded-lg border border-white/5 bg-white/[0.02] px-3 py-2 text-left hover:border-white/20 disabled:opacity-50"
                      >
                        <div>
                          <div>{label}</div>
                          <div className="text-[10px] text-white/40">
                            {on ? `${active.recipient_count} recipients` : "Disabled"}
                          </div>
                        </div>
                        <span
                          className={`relative h-4 w-7 rounded-full ${on ? "bg-emerald-400" : "bg-white/10"}`}
                        >
                          <span
                            className={`absolute top-0.5 h-3 w-3 rounded-full bg-white transition ${on ? "left-3.5" : "left-0.5"}`}
                          />
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="rounded-2xl border border-[var(--op-brand)]/30 bg-[var(--op-brand)]/8 p-4">
                <div className="inline-flex items-center gap-1.5 text-xs font-medium">
                  <Sparkles className="h-3.5 w-3.5 text-[var(--op-brand)]" />
                  RSVP link
                </div>
                <p className="mt-2 text-[11px] leading-relaxed text-white/70">
                  Share this personalized link — every recipient gets their own QR + language
                  preference.
                </p>
                <a
                  href={`https://ryzionos.com/i/${active.rsvp_slug}`}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-3 inline-flex items-center gap-1.5 text-[11px] text-[#a8bcff] hover:underline"
                >
                  <ExternalLink className="h-3 w-3" />
                  ryzionos.com/i/{active.rsvp_slug}
                </a>
              </div>
            </>
          ) : (
            <div className="rounded-2xl border border-dashed border-white/10 p-6 text-xs text-white/40">
              Create your first invitation to start editing.
            </div>
          )}
        </div>
      </div>

      {showNew && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm"
          onClick={() => setShowNew(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl border border-white/10 bg-[#0b0d12] p-6"
          >
            <h2 className="text-lg font-semibold">New invitation</h2>
            <p className="mt-1 text-xs text-white/50">
              Start with the essentials — edit everything else after.
            </p>
            <div className="mt-4 space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-2">
                <input
                  placeholder="Partner A"
                  value={newForm.couple_a}
                  onChange={(e) => setNewForm({ ...newForm, couple_a: e.target.value })}
                  className="rounded-lg border border-white/10 bg-white/5 px-3 py-2 outline-none focus:border-[var(--op-brand)]/50"
                />
                <input
                  placeholder="Partner B"
                  value={newForm.couple_b}
                  onChange={(e) => setNewForm({ ...newForm, couple_b: e.target.value })}
                  className="rounded-lg border border-white/10 bg-white/5 px-3 py-2 outline-none focus:border-[var(--op-brand)]/50"
                />
              </div>
              <input
                type="date"
                value={newForm.wedding_date}
                onChange={(e) => setNewForm({ ...newForm, wedding_date: e.target.value })}
                className="w-full rounded-lg border border-white/10 bg-white/5 px-3 py-2 outline-none focus:border-[var(--op-brand)]/50"
              />
              <input
                placeholder="Venue"
                value={newForm.venue}
                onChange={(e) => setNewForm({ ...newForm, venue: e.target.value })}
                className="w-full rounded-lg border border-white/10 bg-white/5 px-3 py-2 outline-none focus:border-[var(--op-brand)]/50"
              />
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                onClick={() => setShowNew(false)}
                className="rounded-xl border border-white/10 px-3 py-2 text-xs"
              >
                Cancel
              </button>
              <button
                onClick={handleCreate}
                disabled={!newForm.couple_a.trim() || !newForm.couple_b.trim()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-white px-3 py-2 text-xs font-medium text-black disabled:opacity-40"
              >
                <Plus className="h-3 w-3" />
                Create
              </button>
            </div>
          </div>
        </div>
      )}
    </Layout>
  );
}

function Field({
  label,
  value,
  onCommit,
  prefix,
  disabled,
}: {
  label: string;
  value: string;
  onCommit: (v: string) => void;
  prefix?: string;
  disabled?: boolean;
}) {
  const [local, setLocal] = useState(value);
  useEffect(() => setLocal(value), [value]);
  return (
    <div>
      <label className="text-[10px] uppercase tracking-widest text-white/40">{label}</label>
      <div className="mt-1 flex items-center rounded-lg border border-white/10 bg-white/5 focus-within:border-[var(--op-brand)]/50">
        {prefix && <span className="pl-2 text-[10px] text-white/40">{prefix}</span>}
        <input
          value={local}
          disabled={disabled}
          onChange={(e) => setLocal(e.target.value)}
          onBlur={() => local !== value && onCommit(local)}
          className="w-full bg-transparent px-2 py-1.5 text-xs outline-none disabled:opacity-50"
        />
      </div>
    </div>
  );
}
