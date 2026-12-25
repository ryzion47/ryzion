import { useEffect, useMemo, useState } from "react";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { toast } from "sonner";
import { useIsStaff } from "./shell";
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
  UserPlus,
  CheckCircle2,
  Copy,
  Check,
  Loader2,
  Pencil,
  FileSignature,
} from "lucide-react";
import { isValidPhone, nextStepFor, scoreLead } from "@/lib/lead-score";
import { isBookedStage } from "@/lib/crm-stage-roles";
import { formatInrShort } from "@/lib/format-money";
import { daysUntil } from "@/lib/format-date";
import { useModalA11y } from "@/hooks/use-modal-a11y";
import {
  createLead,
  deleteLead,
  getCrmBoard,
  moveLead,
  updateLead,
  convertLeadToClient,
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
  is_converted?: boolean;
  client_user_id?: string | null;
  is_features_unlocked?: boolean;
  is_album_submitted?: boolean;
  /** Latest signed proposal, from the board query (ISSUE-041). */
  signed_proposal?: { total: number; signed_at: string | null } | null;
};

function fmtBudget(n: number | null | undefined) {
  if (!n) return "—";
  return formatInrShort(n);
}

type BoardData = { leads: Lead[] } & Record<string, unknown>;

/** Board columns: at least 240px each, sharing any extra width. */
function boardGrid(columns: number): React.CSSProperties {
  return {
    gridTemplateColumns: `repeat(${columns}, minmax(240px, 1fr))`,
    minWidth: `${columns * 240 + (columns - 1) * 12}px`,
  };
}

export function CRMContent() {
  const qc = useQueryClient();
  const isStaff = useIsStaff();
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
  // The open lead is looked up from the board data by id, so the panel follows every change
  // (a stage move used to leave the old stage highlighted, ISSUE-035).
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const setSelected = (l: Lead | null) => setSelectedId(l?.id ?? null);
  const [creating, setCreating] = useState(false);

  const stages: Stage[] = (data?.stages ?? []) as any[];
  const allLeads: Lead[] = (data?.leads ?? []) as any[];
  const selected = selectedId ? (allLeads.find((l) => l.id === selectedId) ?? null) : null;

  // ?lead=<id> (from the ⌘K search) opens that lead once the board has loaded.
  const search = useSearch({ from: "/app/crm" });
  const navigate = useNavigate();
  useEffect(() => {
    if (!search.lead || !data) return;
    if (allLeads.some((l) => l.id === search.lead)) setSelectedId(search.lead);
    navigate({ to: "/app/crm", search: {}, replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search.lead, data]);
  const leads = useMemo(
    () =>
      query
        ? allLeads.filter((l) => l.couple_name.toLowerCase().includes(query.toLowerCase()))
        : allLeads,
    [allLeads, query],
  );

  // Booked = a booked stage (won, or "Deposit Paid"), or a signed proposal (at the signed price).
  // "In pipeline" is what is still open: not booked and not lost. It counted every lead, so the
  // booked ones were in both numbers (QA 25 Dec, ISSUE-062).
  const stageOf = (l: Lead) => stages.find((s) => s.id === l.stage_id);
  const isBookedLead = (l: Lead) => !!l.signed_proposal || isBookedStage(stageOf(l));
  const totalValue = leads.reduce(
    (s, l) => (isBookedLead(l) || stageOf(l)?.is_lost ? s : s + (l.budget_amount ?? 0)),
    0,
  );
  const wonValue = leads.reduce((sum, l) => {
    if (l.signed_proposal) return sum + l.signed_proposal.total;
    return isBookedStage(stageOf(l)) ? sum + (l.budget_amount ?? 0) : sum;
  }, 0);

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
            l.id === v.lead_id ? { ...l, stage_id: v.stage_id, position: v.position } : l,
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
    // Show the change at once; roll back if the save fails.
    onMutate: async (v: Partial<Lead> & { id: string }) => {
      await qc.cancelQueries({ queryKey: ["crm-board"] });
      const prev = qc.getQueryData<BoardData>(["crm-board"]);
      qc.setQueryData<BoardData>(["crm-board"], (old) =>
        old ? { ...old, leads: old.leads.map((l) => (l.id === v.id ? { ...l, ...v } : l)) } : old,
      );
      return { prev };
    },
    onError: (err: Error, _v, ctx) => {
      if (ctx?.prev) qc.setQueryData(["crm-board"], ctx.prev);
      toast.error("Could not update lead", { description: err?.message ?? String(err) });
    },
    onSettled: () => qc.invalidateQueries({ queryKey: ["crm-board"] }),
  });

  // Every change re-scores the lead from its details (ISSUE-039).
  const patchLead = (lead: Lead, v: Partial<Lead>) => {
    const score = scoreLead({ ...lead, ...v }, stages);
    patchMut.mutate({ id: lead.id, ...v, ...(score !== lead.score ? { score } : {}) });
  };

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
    const targetLead = allLeads.find((l) => l.id === leadId);
    if (targetLead?.is_converted) {
      toast.error("Converted clients cannot be moved back to other stages.");
      return;
    }
    const stageLeads = allLeads.filter((l) => l.stage_id === stageId);
    const nextPos = stageLeads.length;
    moveMut.mutate({ lead_id: leadId, stage_id: stageId, position: nextPos });
  };

  return (
    <div className="mx-auto max-w-[1400px] pt-8">
      <div className="flex items-end justify-between gap-6 flex-wrap">
        <div>
          <p className="text-[11px] uppercase tracking-[0.24em] text-white/40">CRM</p>
          <h1 className="mt-2 text-[32px] leading-[1.05] tracking-tight font-semibold">Pipeline</h1>
          {isLoading ? (
            // Not "0 leads": the numbers aren't known yet.
            <p className="mt-1.5 text-[13.5px] text-white/40">Loading pipeline…</p>
          ) : (
            <p className="mt-1.5 text-[13.5px] text-white/50">
              <span className="text-white">
                {leads.length} {leads.length === 1 ? "lead" : "leads"}
              </span>{" "}
              · <span className="text-white">{formatInrShort(totalValue)}</span> in pipeline ·{" "}
              <span className="text-emerald-400">{formatInrShort(wonValue)}</span> booked
            </p>
          )}
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex items-center rounded-lg border border-[var(--op-line-strong)] bg-white/[0.03] p-0.5">
            <button
              onClick={() => setView("kanban")}
              className={`h-7 px-2.5 flex items-center gap-1 text-[11.5px] rounded ${
                view === "kanban" ? "bg-white/10 text-white" : "text-white/50 hover:text-white"
              }`}
            >
              <LayoutGrid className="h-3 w-3" /> Board
            </button>
            <button
              onClick={() => setView("list")}
              className={`h-7 px-2.5 flex items-center gap-1 text-[11.5px] rounded ${
                view === "list" ? "bg-white/10 text-white" : "text-white/50 hover:text-white"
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
              className="h-8 pl-7 pr-2 rounded-md bg-white/[0.04] border border-[var(--op-line-strong)] text-[12px] placeholder:text-white/30 outline-none focus:border-white/20 w-40 sm:w-52"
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
          <div className="overflow-x-auto pb-2">
            <div className="grid gap-3" style={boardGrid(6)}>
              {Array.from({ length: 6 }).map((_, i) => (
                <div
                  key={i}
                  className="h-72 rounded-xl border border-[var(--op-line)] bg-white/[0.02] animate-pulse"
                />
              ))}
            </div>
          </div>
        ) : view === "kanban" ? (
          // Columns keep a readable width and the board scrolls sideways when they don't fit.
          // Six columns squeezed into a laptop or phone width cut names to "M…" (ISSUE-033).
          <div className="overflow-x-auto pb-2 snap-x snap-mandatory sm:snap-none">
            <div className="grid gap-3" style={boardGrid(Math.max(stages.length, 1))}>
              {stages.map((stage) => {
                const items = leads
                  .filter((l) => l.stage_id === stage.id)
                  .sort((a, b) => a.position - b.position);
                const total = items.reduce((s, l) => s + (l.budget_amount ?? 0), 0);
                return (
                  <div
                    key={stage.id}
                    className="min-w-0 snap-start"
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={handleDrop(stage.id)}
                  >
                    <div
                      className="rounded-t-xl border border-[var(--op-line-strong)] border-b-0 px-3.5 py-2.5 flex items-center justify-between gap-2"
                      style={{
                        background: `linear-gradient(180deg, ${stage.color}22, transparent)`,
                      }}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className="h-1.5 w-1.5 rounded-full shrink-0"
                          style={{ background: stage.color }}
                        />
                        <span className="text-[12.5px] font-medium text-white/90 truncate">
                          {stage.name}
                        </span>
                        <span className="shrink-0 text-[10.5px] text-white/40 rounded-full bg-white/[0.06] px-1.5 py-0.5">
                          {items.length}
                        </span>
                      </div>
                      <span className="shrink-0 text-[11px] text-white/50 tabular-nums">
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
                          draggable={!l.is_converted}
                          onDragStart={(e: any) => {
                            if (l.is_converted) {
                              e.preventDefault();
                              return;
                            }
                            e.dataTransfer.setData("text/lead-id", l.id);
                          }}
                          onClick={() => setSelected(l)}
                          className={`group w-full text-left rounded-xl border border-[var(--op-line)] bg-white/[0.03] hover:bg-white/[0.06] hover:border-white/15 transition p-3 ${
                            l.is_converted ? "cursor-default" : "cursor-grab active:cursor-grabbing"
                          }`}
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
                            <ScorePill score={scoreLead(l, stages)} />
                          </div>
                          {l.signed_proposal && (
                            <div className="mt-2 inline-flex items-center gap-1 rounded-full bg-emerald-500/10 text-emerald-300 text-[10px] px-1.5 py-0.5">
                              <FileSignature className="h-2.5 w-2.5" /> Signed
                            </div>
                          )}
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
            onPatch={(v) => patchLead(selected, v)}
            onDelete={isStaff ? undefined : () => removeMut.mutate(selected.id)}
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
        .sort((a, b) => new Date(a.wedding_date!).getTime() - new Date(b.wedding_date!).getTime())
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
            <div className="h-8 w-8 rounded-lg bg-gradient-to-br from-[var(--op-brand)]/40 to-[#7F45DA]/40 grid place-items-center">
              <Heart className="h-3.5 w-3.5 text-rose-300" />
            </div>
            <div className="min-w-0">
              <div className="text-[12.5px] font-medium truncate">{l.couple_name}</div>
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
    <div className="overflow-x-auto rounded-xl border border-white/[0.07] bg-white/[0.015] backdrop-blur-xl">
      <table className="w-full min-w-[560px] text-[12.5px]">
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
                  <ScorePill score={scoreLead(l, stages)} />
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
  /** Omitted for staff — the delete-lead button is hidden when absent. */
  onDelete?: () => void;
}) {
  const [notes, setNotes] = useState(lead.notes ?? "");
  useEffect(() => setNotes(lead.notes ?? ""), [lead.id]);
  const days = daysUntil(lead.wedding_date);
  const score = scoreLead(lead, stages);
  // A login exists once the lead is converted, or once the client signed a proposal (signing
  // creates their portal login). "Convert to client" used to offer a second one (ISSUE-041).
  const hasClientLogin = !!(lead.is_converted || lead.client_user_id);

  // Edit the lead's details after it's created (ISSUE-034).
  const [editing, setEditing] = useState(false);
  useEffect(() => setEditing(false), [lead.id]);
  // Escape closes the edit form first, then the panel (ISSUE-059).
  const { ref: panelRef, dialogProps: panelProps } = useModalA11y<HTMLElement>(
    true,
    () => (editing ? setEditing(false) : onClose()),
    { label: `Lead: ${lead.couple_name}`, focusFirstField: false },
  );

  const [showConvert, setShowConvert] = useState(false);
  const [convertEmail, setConvertEmail] = useState(lead.contact_email ?? "");
  const [convertName, setConvertName] = useState(lead.couple_name);
  const [convertPassword, setConvertPassword] = useState("");
  const [createdClient, setCreatedClient] = useState<any>(null);
  const [isConverting, setIsConverting] = useState(false);
  const convert = useServerFn(convertLeadToClient);

  // Sync state when lead changes
  useEffect(() => {
    setConvertEmail(lead.contact_email ?? "");
    setConvertName(lead.couple_name);
    setConvertPassword("");
    setCreatedClient(null);
    setShowConvert(false);
  }, [lead.id]);

  const handleConvert = async () => {
    if (!convertEmail || !convertName) {
      toast.error("Name and Email are required");
      return;
    }
    setIsConverting(true);
    try {
      const res = await convert({
        data: {
          leadId: lead.id,
          email: convertEmail,
          fullName: convertName,
          password: convertPassword || undefined,
        },
      });
      setCreatedClient(res);
      toast.success("Lead successfully converted to Client!");
      onPatch({ is_converted: true });
    } catch (e: any) {
      toast.error("Failed to convert lead", { description: e?.message ?? String(e) });
    } finally {
      setIsConverting(false);
    }
  };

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
        ref={panelRef}
        {...panelProps}
        initial={{ x: "100%" }}
        animate={{ x: 0 }}
        exit={{ x: "100%" }}
        transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
        className="fixed top-0 right-0 z-50 h-screen w-full sm:w-[520px] bg-[#0d0d0f] border-l border-[var(--op-line-strong)] overflow-y-auto outline-none"
      >
        <div className="relative h-32 bg-gradient-to-br from-[var(--op-brand)]/40 via-[#7F45DA]/30 to-transparent">
          <button
            onClick={onClose}
            aria-label="Close lead details"
            className="absolute top-3 right-3 h-8 w-8 grid place-items-center rounded-lg bg-black/30 hover:bg-black/50 text-white/80"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="px-6 -mt-8 relative pb-10">
          <div className="h-16 w-16 rounded-2xl bg-gradient-to-br from-[var(--op-brand)] to-[#7F45DA] ring-4 ring-[#0d0d0f] grid place-items-center text-[22px] font-semibold">
            {lead.couple_name.slice(0, 1)}
          </div>
          <div className="mt-3 flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 className="text-[22px] font-semibold tracking-tight break-words">
                {lead.couple_name}
              </h2>
              <p className="text-[12.5px] text-white/50">
                {lead.city ?? "—"} · {lead.source ?? "Direct"}
              </p>
            </div>
            {!editing && (
              <button
                onClick={() => setEditing(true)}
                className="shrink-0 h-8 px-2.5 rounded-lg border border-[var(--op-line-strong)] text-[11.5px] text-white/80 hover:bg-white/5 flex items-center gap-1.5"
              >
                <Pencil className="h-3 w-3" /> Edit details
              </button>
            )}
          </div>

          {editing && (
            <EditLeadForm
              lead={lead}
              onCancel={() => setEditing(false)}
              onSave={(v) => {
                onPatch(v);
                setEditing(false);
                toast.success("Lead updated");
              }}
            />
          )}

          {lead.signed_proposal && (
            <div className="mt-5 rounded-xl border border-emerald-500/25 bg-emerald-500/[0.06] p-3.5 flex items-center gap-2.5">
              <FileSignature className="h-4 w-4 text-emerald-400 shrink-0" />
              <div className="text-[12.5px]">
                <span className="font-semibold text-emerald-300">Proposal signed</span>
                <span className="text-white/60">
                  {" "}
                  · ₹{lead.signed_proposal.total.toLocaleString("en-IN")}
                  {lead.signed_proposal.signed_at
                    ? ` · ${new Date(lead.signed_proposal.signed_at).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}`
                    : ""}
                </span>
              </div>
            </div>
          )}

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
                <div className="text-[34px] font-semibold tabular-nums leading-none">{days}</div>
                <div className="text-[10.5px] text-white/50 mt-1">
                  {days === 1 ? "day" : "days"}
                </div>
              </div>
            </div>
          )}

          <div className="mt-5">
            <label className="text-[10.5px] uppercase tracking-widest text-white/40">Stage</label>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {stages.map((s) => (
                <button
                  key={s.id}
                  disabled={lead.is_converted}
                  onClick={() => onPatch({ stage_id: s.id })}
                  className={`text-[11.5px] px-2.5 py-1 rounded-full border transition ${
                    s.id === lead.stage_id ? "text-white" : "text-white/60 hover:text-white"
                  } ${lead.is_converted ? "cursor-not-allowed opacity-60" : ""}`}
                  style={{
                    borderColor: s.id === lead.stage_id ? s.color : "rgba(255,255,255,0.1)",
                    background: s.id === lead.stage_id ? `${s.color}22` : "transparent",
                  }}
                >
                  {s.name}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-6 grid grid-cols-2 gap-3">
            <Stat label="Budget" value={fmtBudget(lead.budget_amount)} />
            <Stat label="Score" value={String(score)} />
            <Stat label="Email" value={lead.contact_email ?? "—"} />
            <Stat label="Phone" value={lead.contact_phone ?? "—"} />
          </div>

          {/* Client Conversion Section */}
          <div className="mt-6 border-t border-[var(--op-line-strong)] pt-6">
            {hasClientLogin ? (
              <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-4 flex items-start gap-2.5">
                <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5" />
                <div>
                  <div className="text-[12.5px] font-semibold text-emerald-400">
                    {lead.is_converted ? "Converted to Client" : "Client login created"}
                  </div>
                  <p className="mt-0.5 text-[11px] text-white/40 leading-relaxed">
                    {lead.is_converted
                      ? "This lead is linked to an active client user profile. They can sign in to their portal page."
                      : "Their login was made when they signed the proposal. Find it under Clients."}
                  </p>
                </div>
              </div>
            ) : createdClient ? (
              <motion.div
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                className="rounded-xl border border-emerald-500/25 bg-emerald-500/5 p-4 relative"
              >
                <div className="flex items-center gap-2 text-emerald-400 font-semibold text-xs mb-2">
                  <Check className="h-4 w-4" />
                  <span>Converted successfully!</span>
                </div>
                <div className="space-y-1.5 rounded-lg bg-black/40 border border-white/5 p-3 text-[11px] font-mono text-white/80">
                  <div>
                    <span className="text-white/40">Email:</span> {createdClient.email}
                  </div>
                  {createdClient.tempPassword && (
                    <div>
                      <span className="text-white/40">Password:</span> {createdClient.tempPassword}
                    </div>
                  )}
                </div>
                <button
                  onClick={() => {
                    const text = `Hey ${convertName},\n\nHere is the login credentials to your Workspace:\nURL: ${window.location.origin}/login\nEmail: ${createdClient.email}${createdClient.tempPassword ? `\nPassword: ${createdClient.tempPassword}` : ""}\n\nYou can now log in to view your milestones, select photos, and track billing.`;
                    navigator.clipboard.writeText(text);
                    toast.success("Credentials copied to clipboard!");
                  }}
                  className="mt-3 w-full h-8 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-black font-semibold text-[11px] flex items-center justify-center gap-1.5 transition"
                >
                  <Copy className="h-3.5 w-3.5" />
                  Copy credentials
                </button>
              </motion.div>
            ) : showConvert ? (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: "auto" }}
                className="space-y-3.5 bg-white/[0.02] border border-white/5 rounded-xl p-4"
              >
                <div className="text-[12px] font-semibold text-white/90">
                  Convert to Client Account
                </div>
                <div className="space-y-3">
                  <div>
                    <label className="block text-[9.5px] font-medium text-white/40 uppercase mb-1">
                      Full Name
                    </label>
                    <input
                      type="text"
                      value={convertName}
                      onChange={(e) => setConvertName(e.target.value)}
                      className="w-full h-9 rounded-lg bg-white/[0.03] border border-white/10 px-3 text-xs text-white placeholder-white/30 focus:outline-none focus:border-white/20"
                    />
                  </div>
                  <div>
                    <label className="block text-[9.5px] font-medium text-white/40 uppercase mb-1">
                      Email Address
                    </label>
                    <input
                      type="email"
                      value={convertEmail}
                      onChange={(e) => setConvertEmail(e.target.value)}
                      className="w-full h-9 rounded-lg bg-white/[0.03] border border-white/10 px-3 text-xs text-white placeholder-white/30 focus:outline-none focus:border-white/20"
                    />
                  </div>
                  <div>
                    <label className="block text-[9.5px] font-medium text-white/40 uppercase mb-1">
                      Password (Optional)
                    </label>
                    <input
                      type="text"
                      placeholder="Auto-generated if empty"
                      value={convertPassword}
                      onChange={(e) => setConvertPassword(e.target.value)}
                      className="w-full h-9 rounded-lg bg-white/[0.03] border border-white/10 px-3 text-xs text-white placeholder-white/30 focus:outline-none focus:border-white/20"
                    />
                  </div>
                  <div className="flex gap-2 pt-1">
                    <button
                      onClick={() => setShowConvert(false)}
                      className="flex-1 h-8 rounded-lg border border-white/10 hover:bg-white/5 text-[11px] transition"
                    >
                      Cancel
                    </button>
                    <button
                      disabled={isConverting || !convertEmail || !convertName}
                      onClick={handleConvert}
                      className="flex-1 h-8 rounded-lg bg-white text-black font-medium text-[11px] hover:bg-white/90 transition flex items-center justify-center gap-1"
                    >
                      {isConverting && <Loader2 className="h-3 w-3 animate-spin" />}
                      Create Login
                    </button>
                  </div>
                </div>
              </motion.div>
            ) : (
              <button
                onClick={() => setShowConvert(true)}
                className="w-full flex items-center justify-center gap-1.5 h-10 rounded-xl bg-white text-black font-semibold text-xs hover:bg-white/90 transition"
              >
                <UserPlus className="h-4 w-4" /> Convert to client
              </button>
            )}
          </div>

          <div className="mt-6 rounded-xl border border-[var(--op-line-strong)] bg-gradient-to-br from-[var(--op-brand)]/12 via-transparent to-[#7F45DA]/8 p-4">
            <div className="flex items-center gap-2">
              <Sparkles className="h-3.5 w-3.5 text-[#a3b8ff]" />
              <span className="text-[11.5px] font-medium">Suggested next step</span>
            </div>
            <p className="mt-2 text-[13px] text-white/80 leading-relaxed">
              {nextStepFor(lead, stages)}
            </p>
          </div>

          <div className="mt-6">
            <label className="text-[10.5px] uppercase tracking-widest text-white/40">Notes</label>
            <textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              onBlur={() => notes !== (lead.notes ?? "") && onPatch({ notes })}
              rows={4}
              className="mt-2 w-full rounded-xl bg-white/[0.03] border border-[var(--op-line-strong)] p-3 text-[13px] outline-none focus:border-white/25"
              placeholder="Add notes about the couple, venue, preferences…"
            />
          </div>

          {lead.is_converted ? (
            <div className="mt-6 flex items-center gap-1.5 text-[11.5px] text-white/30">
              <Trash2 className="h-3.5 w-3.5" /> Converted clients cannot be deleted from CRM
            </div>
          ) : onDelete ? (
            <button
              onClick={onDelete}
              className="mt-6 flex items-center gap-1.5 text-[12px] text-rose-300 hover:text-rose-200"
            >
              <Trash2 className="h-3.5 w-3.5" /> Delete lead
            </button>
          ) : null}
        </div>
      </motion.aside>
    </>
  );
}

function EditLeadForm({
  lead,
  onCancel,
  onSave,
}: {
  lead: Lead;
  onCancel: () => void;
  onSave: (v: Partial<Lead>) => void;
}) {
  const [form, setForm] = useState({
    couple_name: lead.couple_name,
    contact_email: lead.contact_email ?? "",
    contact_phone: lead.contact_phone ?? "",
    city: lead.city ?? "",
    source: lead.source ?? "",
    wedding_date: lead.wedding_date ?? "",
    budget_amount: lead.budget_amount != null ? String(lead.budget_amount) : "",
  });
  const emailError =
    form.contact_email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.contact_email.trim())
      ? "Invalid email format"
      : null;
  const phoneError =
    form.contact_phone.trim() && !isValidPhone(form.contact_phone)
      ? "Enter a phone number, like +91 98765 43210"
      : null;
  const budgetError =
    form.budget_amount !== "" && !(Number(form.budget_amount) >= 0)
      ? "Budget can't be negative"
      : null;
  const nameError = form.couple_name.trim() ? null : "Required";

  return (
    <div className="mt-5 rounded-xl border border-[var(--op-line-strong)] bg-white/[0.02] p-4">
      <div className="grid grid-cols-2 gap-3">
        <Field
          label="Couple name"
          value={form.couple_name}
          onChange={(v) => setForm({ ...form, couple_name: v })}
          wide
          required
          error={nameError}
        />
        <Field
          label="Email"
          value={form.contact_email}
          onChange={(v) => setForm({ ...form, contact_email: v })}
          placeholder="hello@example.com"
          error={emailError}
        />
        <Field
          label="Phone"
          value={form.contact_phone}
          onChange={(v) => setForm({ ...form, contact_phone: v })}
          placeholder="+91…"
          error={phoneError}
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
          placeholder="Instagram, referral…"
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
          error={budgetError}
        />
      </div>
      <div className="mt-4 flex gap-2">
        <button
          onClick={onCancel}
          className="flex-1 h-9 rounded-lg border border-white/10 hover:bg-white/5 text-[12px] transition"
        >
          Cancel
        </button>
        <button
          disabled={!!(emailError || phoneError || budgetError || nameError)}
          onClick={() =>
            onSave({
              couple_name: form.couple_name.trim(),
              contact_email: form.contact_email.trim() || null,
              contact_phone: form.contact_phone.trim() || null,
              city: form.city.trim() || null,
              source: form.source.trim() || null,
              wedding_date: form.wedding_date || null,
              budget_amount: form.budget_amount === "" ? null : Number(form.budget_amount),
            })
          }
          className="flex-1 h-9 rounded-lg bg-white text-black font-medium text-[12px] hover:bg-white/90 disabled:opacity-40 transition"
        >
          Save changes
        </button>
      </div>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-[var(--op-line)] bg-white/[0.02] px-3 py-2.5">
      <div className="text-[9.5px] uppercase tracking-widest text-white/40">{label}</div>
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
  const { ref: dialogRef, dialogProps } = useModalA11y<HTMLDivElement>(true, onClose, {
    labelledBy: "new-lead-title",
  });
  const [form, setForm] = useState({
    couple_name: "",
    contact_email: "",
    contact_phone: "",
    city: "",
    wedding_date: "",
    budget_amount: "",
    // Empty, with a placeholder. It used to hold the value "Instagram", so a skipped field
    // recorded every lead as Instagram (ISSUE-038).
    source: "",
    stage_id: stages[0]?.id ?? "",
  });

  const [emailError, setEmailError] = useState<string | null>(null);
  // Digits with an optional +, spaces, dashes or brackets; 7 to 15 digits. "abc" used to save
  // as a lead's phone (QA 24 Dec, ISSUE-028).
  const phoneTrim = form.contact_phone.trim();
  const phoneDigits = phoneTrim.replace(/\D/g, "").length;
  const phoneError =
    phoneTrim && (!/^\+?[\d\s\-()]+$/.test(phoneTrim) || phoneDigits < 7 || phoneDigits > 15)
      ? "Enter a phone number, like +91 98765 43210"
      : null;
  const budgetError =
    form.budget_amount !== "" && Number(form.budget_amount) < 0 ? "Budget can't be negative" : null;

  const validateEmail = (val: string) => {
    if (!val) {
      setEmailError(null);
      return true;
    }
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(val)) {
      setEmailError("Invalid email format");
      return false;
    }
    setEmailError(null);
    return true;
  };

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
        <div
          ref={dialogRef}
          {...dialogProps}
          className="w-full max-w-md rounded-2xl border border-[var(--op-line-strong)] bg-[#0d0d0f] p-6 outline-none"
        >
          <div className="flex items-center justify-between">
            <h3 id="new-lead-title" className="text-[17px] font-semibold">
              New lead
            </h3>
            <button
              onClick={onClose}
              aria-label="Close"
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
              onChange={(v) => {
                setForm({ ...form, contact_email: v });
                validateEmail(v);
              }}
              placeholder="hello@example.com"
              error={emailError}
            />
            <Field
              label="Phone"
              value={form.contact_phone}
              onChange={(v) => setForm({ ...form, contact_phone: v })}
              placeholder="+91…"
              error={phoneError}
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
              placeholder="Instagram, referral…"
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
              error={budgetError}
            />
            <div className="col-span-2">
              <label className="text-[10.5px] uppercase tracking-widest text-white/40">Stage</label>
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
            disabled={
              !form.couple_name || submitting || !!emailError || !!phoneError || !!budgetError
            }
            onClick={() => {
              if (form.contact_email && !validateEmail(form.contact_email)) {
                return;
              }
              const lead = {
                couple_name: form.couple_name,
                contact_email: form.contact_email || null,
                contact_phone: form.contact_phone || null,
                city: form.city || null,
                source: form.source.trim() || null,
                wedding_date: form.wedding_date || null,
                budget_amount: form.budget_amount ? Number(form.budget_amount) : null,
                stage_id: form.stage_id || undefined,
              };
              onSubmit({ ...lead, score: scoreLead(lead, stages) });
            }}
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
  error,
}: {
  label: string;
  value: string | number;
  onChange: (v: string) => void;
  placeholder?: string;
  type?: string;
  wide?: boolean;
  required?: boolean;
  error?: string | null;
}) {
  return (
    <div className={wide ? "col-span-2" : ""}>
      <div className="flex justify-between items-center">
        <label className="text-[10.5px] uppercase tracking-widest text-white/40">
          {label} {required && <span className="text-rose-400">*</span>}
        </label>
        {error && <span className="text-[9.5px] text-rose-400 font-medium">{error}</span>}
      </div>
      <input
        type={type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className={`mt-1.5 w-full h-9 rounded-lg bg-white/[0.03] border text-[13px] px-2.5 outline-none placeholder:text-white/25 focus:border-white/25 transition-colors ${
          error ? "border-rose-500/50 focus:border-rose-500/80" : "border-[var(--op-line-strong)]"
        }`}
      />
    </div>
  );
}
