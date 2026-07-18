import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { motion, AnimatePresence } from "motion/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  Plus,
  LayoutGrid,
  List,
  Search,
  IndianRupee,
  MapPin,
  Calendar as CalIcon,
  X,
  Sparkles,
  Heart,
  Trash2,
  ChevronRight,
} from "lucide-react";
import {
  createLead,
  deleteLead,
  getCrmBoard,
  moveLead,
  updateLead,
} from "@/lib/crm.functions";

type Stage = {
  id: string;
  name: string;
  color: string;
  position: number;
  is_won: boolean;
  is_lost: boolean;
};
type Lead = {
  id: string;
  couple_name: string;
  contact_email: string | null;
  contact_phone: string | null;
  city: string | null;
  event_type: string | null;
  wedding_date: string | null;
  budget_amount: number | null;
  currency: string;
  source: string | null;
  notes: string | null;
  score: number;
  stage_id: string;
  position: number;
  status: string;
  updated_at: string;
};

function daysUntil(date: string | null): number | null {
  if (!date) return null;
  const diff = new Date(date + "T00:00:00").getTime() - Date.now();
  return Math.ceil(diff / (1000 * 60 * 60 * 24));
}

function fmtBudget(n: number | null | undefined) {
  if (!n) return "—";
  if (n >= 100000) return `₹${(n / 100000).toFixed(1)}L`;
  return `₹${(n / 1000).toFixed(0)}K`;
}

export function CRMContent() {
  const qc = useQueryClient();
  const board = useServerFn(getCrmBoard);
  const create = useServerFn(createLead);
  const move = useServerFn(moveLead);
  const patch = useServerFn(updateLead);
  const remove = useServerFn(deleteLead);

  const { data, isLoading } = useQuery({
    queryKey: ["crm-board"],
    queryFn: () => board(),
  });

  const [view, setView] = useState<"kanban" | "list">("kanban");
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<Lead | null>(null);
  const [creating, setCreating] = useState(false);

  const stages: Stage[] = data?.stages ?? [];
  const allLeads: Lead[] = data?.leads ?? [];
  const leads = useMemo(
    () =>
      query
        ? allLeads.filter((l) =>
            l.couple_name.toLowerCase().includes(query.toLowerCase()),
          )
        : allLeads,
    [allLeads, query],
  );

  const totalValue = leads.reduce((s, l) => s + (l.budget_amount ?? 0), 0);
  const wonValue = leads
    .filter((l) => stages.find((s) => s.id === l.stage_id)?.is_won)
    .reduce((s, l) => s + (l.budget_amount ?? 0), 0);

  const moveMut = useMutation({
    mutationFn: async (v: { lead_id: string; stage_id: string; position: number }) =>
      move({ data: v }),
    onMutate: async (v) => {
      await qc.cancelQueries({ queryKey: ["crm-board"] });
      const prev = qc.getQueryData<any>(["crm-board"]);
      qc.setQueryData<any>(["crm-board"], (old: any) => {
        if (!old) return old;
        return {
          ...old,
          leads: old.leads.map((l: Lead) =>
            l.id === v.lead_id
              ? { ...l, stage_id: v.stage_id, position: v.position }
              : l,
          ),
        };
      });
      return { prev };
    },
    onError: (_e, _v, ctx) => ctx?.prev && qc.setQueryData(["crm-board"], ctx.prev),
    onSettled: () => qc.invalidateQueries({ queryKey: ["crm-board"] }),
  });

  const createMut = useMutation({
    mutationFn: async (v: any) => create({ data: v }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["crm-board"] });
      setCreating(false);
      toast.success("Lead created");
    },
    onError: (err: any) => {
      toast.error("Could not create lead", { description: err?.message ?? String(err) });
    },
  });

  const patchMut = useMutation({
    mutationFn: async (v: any) => patch({ data: v }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["crm-board"] }),
    onError: (err: any) => toast.error("Could not update lead", { description: err?.message ?? String(err) }),
  });

  const removeMut = useMutation({
    mutationFn: async (id: string) => remove({ data: { id } }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["crm-board"] });
      setSelected(null);
    },
  });

  const handleDrop = (stageId: string) => (e: React.DragEvent) => {
    e.preventDefault();
    const leadId = e.dataTransfer.getData("text/lead-id");
    if (!leadId) return;
    const stageLeads = allLeads.filter((l) => l.stage_id === stageId);
    const nextPos = stageLeads.length;
    moveMut.mutate({ lead_id: leadId, stage_id: stageId, position: nextPos });
  };

  return (
    <div className="mx-auto max-w-[1400px] pt-8">
      <div className="flex items-end justify-between gap-6 flex-wrap">
        <div>
          <p className="text-[11px] uppercase tracking-[0.24em] text-white/40">CRM</p>
          <h1 className="mt-2 text-[32px] leading-[1.05] tracking-tight font-semibold">
            Pipeline
          </h1>
          <p className="mt-1.5 text-[13.5px] text-white/50">
            <span className="text-white">{leads.length} leads</span> ·{" "}
            <span className="text-white">₹{(totalValue / 100000).toFixed(1)}L</span> in
            pipeline ·{" "}
            <span className="text-emerald-400">
              ₹{(wonValue / 100000).toFixed(1)}L
            </span>{" "}
            booked
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex items-center rounded-lg border border-[var(--op-line-strong)] bg-white/[0.03] p-0.5">
            <button
              onClick={() => setView("kanban")}
              className={`h-7 px-2.5 flex items-center gap-1 text-[11.5px] rounded ${
                view === "kanban"
                  ? "bg-white/10 text-white"
                  : "text-white/50 hover:text-white"
              }`}
            >
              <LayoutGrid className="h-3 w-3" /> Board
            </button>
            <button
              onClick={() => setView("list")}
              className={`h-7 px-2.5 flex items-center gap-1 text-[11.5px] rounded ${
                view === "list"
                  ? "bg-white/10 text-white"
                  : "text-white/50 hover:text-white"
              }`}
            >
              <List className="h-3 w-3" /> List
            </button>
          </div>
          <div className="relative">
            <Search className="h-3 w-3 absolute left-2.5 top-1/2 -translate-y-1/2 text-white/40" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search leads…"
              className="h-8 pl-7 pr-2 rounded-md bg-white/[0.04] border border-[var(--op-line-strong)] text-[12px] placeholder:text-white/30 outline-none focus:border-white/20 w-52"
            />
          </div>
          <button
            onClick={() => setCreating(true)}
            className="h-8 flex items-center gap-1.5 rounded-lg bg-white text-black text-[12.5px] font-medium px-3 hover:bg-white/90"
          >
            <Plus className="h-3.5 w-3.5" /> New lead
          </button>
        </div>
      </div>

      {/* Countdown ribbon */}
      <CountdownRibbon leads={allLeads} />

      <div className="mt-5">
        {isLoading ? (
          <div className="grid grid-cols-6 gap-3">
            {Array.from({ length: 6 }).map((_, i) => (
              <div
                key={i}
                className="h-72 rounded-xl border border-[var(--op-line)] bg-white/[0.02] animate-pulse"
              />
            ))}
          </div>
        ) : view === "kanban" ? (
          <div
            className="grid gap-3"
            style={{ gridTemplateColumns: `repeat(${Math.max(stages.length, 1)}, minmax(0, 1fr))` }}
          >
            {stages.map((stage) => {
              const items = leads
                .filter((l) => l.stage_id === stage.id)
                .sort((a, b) => a.position - b.position);
              const total = items.reduce(
                (s, l) => s + (l.budget_amount ?? 0),
                0,
              );
              return (
                <div
                  key={stage.id}
                  className="min-w-0"
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={handleDrop(stage.id)}
                >
                  <div
                    className="rounded-t-xl border border-[var(--op-line-strong)] border-b-0 px-3.5 py-2.5 flex items-center justify-between"
                    style={{
                      background: `linear-gradient(180deg, ${stage.color}22, transparent)`,
                    }}
                  >
                    <div className="flex items-center gap-2">
                      <span
                        className="h-1.5 w-1.5 rounded-full"
                        style={{ background: stage.color }}
                      />
                      <span className="text-[12.5px] font-medium text-white/90">
                        {stage.name}
                      </span>
                      <span className="text-[10.5px] text-white/40 rounded-full bg-white/[0.06] px-1.5 py-0.5">
                        {items.length}
                      </span>
                    </div>
                    <span className="text-[11px] text-white/50 tabular-nums">
                      {fmtBudget(total)}
                    </span>
                  </div>
                  <div className="rounded-b-xl border border-[var(--op-line-strong)] bg-white/[0.015] backdrop-blur-xl p-2 space-y-2 min-h-[360px]">
                    {items.map((l, i) => (
                      <motion.button
                        key={l.id}
                        layout
                        initial={{ opacity: 0, y: 6 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.24, delay: i * 0.03 }}
                        draggable
                        onDragStart={(e: any) =>
                          e.dataTransfer.setData("text/lead-id", l.id)
                        }
                        onClick={() => setSelected(l)}
                        className="group w-full text-left rounded-xl border border-[var(--op-line)] bg-white/[0.03] hover:bg-white/[0.06] hover:border-white/15 transition p-3 cursor-grab active:cursor-grabbing"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="text-[13px] font-medium text-white/95 truncate">
                              {l.couple_name}
                            </div>
                            <div className="mt-0.5 text-[10.5px] text-white/40 flex items-center gap-1 truncate">
                              <MapPin className="h-2.5 w-2.5" />
                              {l.city ?? "—"} · {l.source ?? "Direct"}
                            </div>
                          </div>
                          <ScorePill score={l.score} />
                        </div>
                        <div className="mt-2.5 flex items-center justify-between">
                          <div className="text-[13.5px] font-semibold tabular-nums flex items-center">
                            <IndianRupee className="h-3 w-3 text-white/50" />
                            {fmtBudget(l.budget_amount).replace("₹", "")}
                          </div>
                          <CountdownBadge date={l.wedding_date} />
                        </div>
                      </motion.button>
                    ))}
                    <button
                      onClick={() => {
                        setCreating(true);
                      }}
                      className="w-full flex items-center justify-center gap-1 rounded-xl border border-dashed border-[var(--op-line-strong)] py-2 text-[11.5px] text-white/40 hover:text-white/70 hover:border-white/20 transition"
                    >
                      <Plus className="h-3 w-3" /> Add lead
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <LeadTable leads={leads} stages={stages} onSelect={setSelected} />
        )}
      </div>

      <AnimatePresence>
        {selected && (
          <LeadDrawer
            lead={selected}
            stages={stages}
            onClose={() => setSelected(null)}
            onPatch={(v) => patchMut.mutate({ id: selected.id, ...v })}
            onDelete={() => removeMut.mutate(selected.id)}
          />
        )}
        {creating && (
          <CreateLeadDialog
            stages={stages}
            onClose={() => setCreating(false)}
            onSubmit={(v) => createMut.mutate(v)}
            submitting={createMut.isPending}
          />
        )}
      </AnimatePresence>
    </div>
  );
}

function ScorePill({ score }: { score: number }) {
  const tone =
    score >= 80
      ? "bg-emerald-400/15 text-emerald-300 border-emerald-400/25"
      : score >= 60
        ? "bg-amber-400/15 text-amber-300 border-amber-400/25"
        : "bg-white/[0.06] text-white/60 border-white/10";
  return (
    <span className={`text-[10px] tabular-nums px-1.5 py-0.5 rounded-full border ${tone}`}>
      {score}
    </span>
  );
}

function CountdownBadge({ date }: { date: string | null }) {
  const d = daysUntil(date);
  if (d === null) return <span className="text-[10px] text-white/30">no date</span>;
  const tone =
    d < 30
      ? "text-rose-300 bg-rose-400/10"
      : d < 90
        ? "text-amber-300 bg-amber-400/10"
        : "text-white/60 bg-white/[0.05]";
  return (
    <span
      className={`text-[10.5px] px-1.5 py-0.5 rounded-full inline-flex items-center gap-1 ${tone}`}
    >
      <CalIcon className="h-2.5 w-2.5" />
      {d < 0 ? "passed" : `${d}d`}
    </span>
  );
}

function CountdownRibbon({ leads }: { leads: Lead[] }) {
  const upcoming = useMemo(
    () =>
      leads
        .filter((l) => l.wedding_date && (daysUntil(l.wedding_date) ?? -1) >= 0)
        .sort(
          (a, b) =>
            new Date(a.wedding_date!).getTime() -
            new Date(b.wedding_date!).getTime(),
        )
        .slice(0, 5),
    [leads],
  );
  if (!upcoming.length) return null;
  return (
    <div className="mt-5 flex gap-2 overflow-x-auto pb-1">
      {upcoming.map((l) => {
        const d = daysUntil(l.wedding_date)!;
        return (
          <div
            key={l.id}
            className="shrink-0 rounded-xl border border-[var(--op-line-strong)] bg-white/[0.03] px-3 py-2 flex items-center gap-2.5 min-w-[220px]"
          >
            <div className="h-8 w-8 rounded-lg bg-gradient-to-br from-[var(--op-brand)]/40 to-[#a855f7]/40 grid place-items-center">
              <Heart className="h-3.5 w-3.5 text-rose-300" />
            </div>
            <div className="min-w-0">
              <div className="text-[12.5px] font-medium truncate">
                {l.couple_name}
              </div>
              <div className="text-[10.5px] text-white/50">
                {new Date(l.wedding_date!).toLocaleDateString(undefined, {
                  month: "short",
                  day: "numeric",
                  year: "numeric",
                })}
              </div>
            </div>
            <div
              className={`ml-auto tabular-nums text-[13px] font-semibold ${
                d < 30 ? "text-rose-300" : d < 90 ? "text-amber-300" : "text-white/80"
              }`}
            >
              {d}d
            </div>
          </div>
        );
      })}
    </div>
  );
}

function LeadTable({
  leads,
  stages,
  onSelect,
}: {
  leads: Lead[];
  stages: Stage[];
  onSelect: (l: Lead) => void;
}) {
  return (
    <div className="overflow-hidden rounded-xl border border-white/[0.07] bg-white/[0.015] backdrop-blur-xl">
      <table className="w-full text-[12.5px]">
        <thead className="bg-white/[0.02]">
          <tr className="text-left text-[10.5px] uppercase tracking-wider text-white/40">
            <th className="px-4 py-2.5 font-medium">Couple</th>
            <th className="px-4 py-2.5 font-medium">Stage</th>
            <th className="px-4 py-2.5 font-medium">Budget</th>
            <th className="px-4 py-2.5 font-medium">Wedding</th>
            <th className="px-4 py-2.5 font-medium">Score</th>
            <th className="px-2 py-2.5" />
          </tr>
        </thead>
        <tbody className="divide-y divide-white/[0.05]">
          {leads.map((l) => {
            const stage = stages.find((s) => s.id === l.stage_id);
            return (
              <tr
                key={l.id}
                onClick={() => onSelect(l)}
                className="cursor-pointer hover:bg-white/[0.03] transition"
              >
                <td className="px-4 py-3">
                  <div className="text-white/95">{l.couple_name}</div>
                  <div className="text-[10.5px] text-white/40">
                    {l.city ?? "—"} · {l.source ?? "Direct"}
                  </div>
                </td>
                <td className="px-4 py-3">
                  <span
                    className="text-[10.5px] px-1.5 py-0.5 rounded-full inline-flex items-center gap-1 border"
                    style={{
                      borderColor: `${stage?.color}55`,
                      color: stage?.color,
                      background: `${stage?.color}12`,
                    }}
                  >
                    {stage?.name ?? "—"}
                  </span>
                </td>
                <td className="px-4 py-3 tabular-nums text-white/90">
                  {fmtBudget(l.budget_amount)}
                </td>
                <td className="px-4 py-3">
                  <CountdownBadge date={l.wedding_date} />
                </td>
                <td className="px-4 py-3">
                  <ScorePill score={l.score} />
                </td>
                <td className="px-2 py-3 text-right">
                  <ChevronRight className="h-3.5 w-3.5 text-white/30 inline" />
                </td>
              </tr>
            );
          })}
          {leads.length === 0 && (
            <tr>
              <td colSpan={6} className="px-4 py-10 text-center text-white/40 text-[13px]">
                No leads yet. Click "New lead" to add your first couple.
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

function LeadDrawer({
  lead,
  stages,
  onClose,
  onPatch,
  onDelete,
}: {
  lead: Lead;
  stages: Stage[];
  onClose: () => void;
  onPatch: (v: Partial<Lead>) => void;
  onDelete: () => void;
}) {
  const [notes, setNotes] = useState(lead.notes ?? "");
  useEffect(() => setNotes(lead.notes ?? ""), [lead.id]);
  const days = daysUntil(lead.wedding_date);
  return (
    <>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        onClick={onClose}
        className="fixed inset-0 z-40 bg-black/50 backdrop-blur-sm"
      />
      <motion.aside
        initial={{ x: "100%" }}
        animate={{ x: 0 }}
        exit={{ x: "100%" }}
        transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
        className="fixed top-0 right-0 z-50 h-screen w-full sm:w-[520px] bg-[#0d0d0f] border-l border-[var(--op-line-strong)] overflow-y-auto"
      >
        <div className="relative h-32 bg-gradient-to-br from-[var(--op-brand)]/40 via-[#a855f7]/30 to-transparent">
          <button
            onClick={onClose}
            className="absolute top-3 right-3 h-8 w-8 grid place-items-center rounded-lg bg-black/30 hover:bg-black/50 text-white/80"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="px-6 -mt-8 relative pb-10">
          <div className="h-16 w-16 rounded-2xl bg-gradient-to-br from-[var(--op-brand)] to-[#a855f7] ring-4 ring-[#0d0d0f] grid place-items-center text-[22px] font-semibold">
            {lead.couple_name.slice(0, 1)}
          </div>
          <h2 className="mt-3 text-[22px] font-semibold tracking-tight">
            {lead.couple_name}
          </h2>
          <p className="text-[12.5px] text-white/50">
            {lead.city ?? "—"} · {lead.source ?? "Direct"}
          </p>

          {days !== null && (
            <div className="mt-5 rounded-2xl border border-[var(--op-line-strong)] bg-white/[0.03] p-4 flex items-center justify-between">
              <div>
                <div className="text-[10.5px] uppercase tracking-widest text-white/40">
                  Wedding countdown
                </div>
                <div className="text-[11.5px] text-white/70 mt-0.5">
                  {new Date(lead.wedding_date!).toLocaleDateString(undefined, {
                    weekday: "long",
                    year: "numeric",
                    month: "long",
                    day: "numeric",
                  })}
                </div>
              </div>
              <div className="text-right">
                <div className="text-[34px] font-semibold tabular-nums leading-none">
                  {days}
                </div>
                <div className="text-[10.5px] text-white/50 mt-1">
                  {days === 1 ? "day" : "days"}
                </div>
              </div>
            </div>
          )}

          <div className="mt-5">
            <label className="text-[10.5px] uppercase tracking-widest text-white/40">
              Stage
            </label>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {stages.map((s) => (
                <button
                  key={s.id}
                  onClick={() => onPatch({ stage_id: s.id })}
                  className={`text-[11.5px] px-2.5 py-1 rounded-full border transition ${
                    s.id === lead.stage_id
                      ? "text-white"
                      : "text-white/60 hover:text-white"
                  }`}
                  style={{
                    borderColor: s.id === lead.stage_id ? s.color : "rgba(255,255,255,0.1)",
                    background:
                      s.id === lead.stage_id ? `${s.color}22` : "transparent",
                  }}
                >
                  {s.name}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-6 grid grid-cols-2 gap-3">
            <Stat label="Budget" value={fmtBudget(lead.budget_amount)} />
            <Stat label="Score" value={String(lead.score)} />
            <Stat label="Email" value={lead.contact_email ?? "—"} />
            <Stat label="Phone" value={lead.contact_phone ?? "—"} />
          </div>

          <div className="mt-6 rounded-xl border border-[var(--op-line-strong)] bg-gradient-to-br from-[var(--op-brand)]/12 via-transparent to-[#a855f7]/8 p-4">
            <div className="flex items-center gap-2">
              <Sparkles className="h-3.5 w-3.5 text-[#a3b8ff]" />
              <span className="text-[11.5px] font-medium">AI insight</span>
            </div>
            <p className="mt-2 text-[13px] text-white/80 leading-relaxed">
              {lead.score >= 80
                ? "High-intent lead — respond within 2 hours to lock a 3× conversion boost."
                : lead.score >= 60
                  ? "Warm lead. Send a proposal within 24h and offer a site visit."
                  : "Nurture with case studies. Re-score after next interaction."}
            </p>
          </div>

          <div className="mt-6">
            <label className="text-[10.5px] uppercase tracking-widest text-white/40">
              Notes
            </label>
            <textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              onBlur={() => notes !== (lead.notes ?? "") && onPatch({ notes })}
              rows={4}
              className="mt-2 w-full rounded-xl bg-white/[0.03] border border-[var(--op-line-strong)] p-3 text-[13px] outline-none focus:border-white/25"
              placeholder="Add notes about the couple, venue, preferences…"
            />
          </div>

          <button
            onClick={onDelete}
            className="mt-6 flex items-center gap-1.5 text-[12px] text-rose-300 hover:text-rose-200"
          >
            <Trash2 className="h-3.5 w-3.5" /> Delete lead
          </button>
        </div>
      </motion.aside>
    </>
  );
}

function Stat({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-[var(--op-line)] bg-white/[0.02] px-3 py-2.5">
      <div className="text-[9.5px] uppercase tracking-widest text-white/40">
        {label}
      </div>
      <div className="mt-1 text-[13.5px] text-white/90 truncate">{value}</div>
    </div>
  );
}

function CreateLeadDialog({
  stages,
  onClose,
  onSubmit,
  submitting,
}: {
  stages: Stage[];
  onClose: () => void;
  onSubmit: (v: any) => void;
  submitting: boolean;
}) {
  const [form, setForm] = useState({
    couple_name: "",
    contact_email: "",
    contact_phone: "",
    city: "",
    wedding_date: "",
    budget_amount: "",
    source: "Instagram",
    score: 60,
    stage_id: stages[0]?.id ?? "",
  });
  return (
    <>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        onClick={onClose}
        className="fixed inset-0 z-40 bg-black/60 backdrop-blur-sm"
      />
      <motion.div
        initial={{ opacity: 0, y: 20, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 20, scale: 0.98 }}
        className="fixed inset-0 z-50 grid place-items-center p-4"
      >
        <div className="w-full max-w-md rounded-2xl border border-[var(--op-line-strong)] bg-[#0d0d0f] p-6">
          <div className="flex items-center justify-between">
            <h3 className="text-[17px] font-semibold">New lead</h3>
            <button
              onClick={onClose}
              className="h-8 w-8 grid place-items-center rounded-lg hover:bg-white/5"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="mt-5 grid grid-cols-2 gap-3">
            <Field
              label="Couple name"
              value={form.couple_name}
              onChange={(v) => setForm({ ...form, couple_name: v })}
              placeholder="Priya × Arjun"
              wide
              required
            />
            <Field
              label="Email"
              value={form.contact_email}
              onChange={(v) => setForm({ ...form, contact_email: v })}
              placeholder="hello@example.com"
            />
            <Field
              label="Phone"
              value={form.contact_phone}
              onChange={(v) => setForm({ ...form, contact_phone: v })}
              placeholder="+91…"
            />
            <Field
              label="City"
              value={form.city}
              onChange={(v) => setForm({ ...form, city: v })}
              placeholder="Bangalore"
            />
            <Field
              label="Source"
              value={form.source}
              onChange={(v) => setForm({ ...form, source: v })}
              placeholder="Instagram"
            />
            <Field
              label="Wedding date"
              value={form.wedding_date}
              onChange={(v) => setForm({ ...form, wedding_date: v })}
              type="date"
            />
            <Field
              label="Budget (₹)"
              value={form.budget_amount}
              onChange={(v) => setForm({ ...form, budget_amount: v })}
              type="number"
              placeholder="250000"
            />
            <div className="col-span-2">
              <label className="text-[10.5px] uppercase tracking-widest text-white/40">
                Stage
              </label>
              <select
                value={form.stage_id}
                onChange={(e) => setForm({ ...form, stage_id: e.target.value })}
                className="mt-1.5 w-full h-9 rounded-lg bg-white/[0.03] border border-[var(--op-line-strong)] text-[13px] px-2 outline-none focus:border-white/25"
              >
                {stages.map((s) => (
                  <option key={s.id} value={s.id} className="bg-[#0d0d0f]">
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <button
            disabled={!form.couple_name || submitting}
            onClick={() =>
              onSubmit({
                couple_name: form.couple_name,
                contact_email: form.contact_email || null,
                contact_phone: form.contact_phone || null,
                city: form.city || null,
                source: form.source || null,
                wedding_date: form.wedding_date || null,
                budget_amount: form.budget_amount
                  ? Number(form.budget_amount)
                  : null,
                score: Number(form.score) || 60,
                stage_id: form.stage_id || undefined,
              })
            }
            className="mt-6 w-full h-10 rounded-xl bg-white text-black text-[13px] font-medium hover:bg-white/90 disabled:opacity-40"
          >
            {submitting ? "Creating…" : "Create lead"}
          </button>
        </div>
      </motion.div>
    </>
  );
}

function Field({
  label,
  value,
  onChange,
  placeholder,
  type = "text",
  wide,
  required,
}: {
  label: string;
  value: string | number;
  onChange: (v: string) => void;
  placeholder?: string;
  type?: string;
  wide?: boolean;
  required?: boolean;
}) {
  return (
    <div className={wide ? "col-span-2" : ""}>
      <label className="text-[10.5px] uppercase tracking-widest text-white/40">
        {label} {required && <span className="text-rose-400">*</span>}
      </label>
      <input
        type={type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="mt-1.5 w-full h-9 rounded-lg bg-white/[0.03] border border-[var(--op-line-strong)] text-[13px] px-2.5 outline-none placeholder:text-white/25 focus:border-white/25"
      />
    </div>
  );
}
