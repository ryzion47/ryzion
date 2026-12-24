import { motion } from "motion/react";
import { Layout, useIsStaff } from "./shell";
import { Link } from "@tanstack/react-router";
import { toast } from "sonner";
import {
  Calendar,
  Users,
  MoreHorizontal,
  Plus,
  LayoutGrid,
  List,
  Heart,
  Sparkles,
  Clock,
  Loader2,
  Trash2,
  X,
} from "lucide-react";
import { useMemo, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  listProjects,
  createProject,
  updateProject,
  deleteProject,
  type ProjectRow,
} from "@/lib/projects.functions";
import { useConfirm } from "@/components/ui/confirm";

const ACCENTS = [
  "from-rose-400 to-orange-300",
  "from-violet-400 to-indigo-300",
  "from-emerald-400 to-teal-300",
  "from-sky-400 to-cyan-300",
  "from-amber-300 to-rose-300",
  "from-fuchsia-400 to-pink-300",
];

const STATUSES = [
  "Kickoff",
  "Planning",
  "On track",
  "At risk",
  "Delivery",
  "Wrap-up",
  "Completed",
  "Cancelled",
];
const TYPES = [
  "Wedding",
  "Engagement",
  "Reception",
  "Sangeet + Wedding",
  "Destination",
  "Anniversary",
];

function daysUntil(d: string | null): number | null {
  if (!d) return null;
  const t = new Date(d).getTime();
  const now = Date.now();
  return Math.round((t - now) / 86_400_000);
}

function fmtDate(d: string | null): string {
  if (!d) return "No date";
  return new Date(d).toLocaleDateString(undefined, {
    month: "short",
    day: "2-digit",
    year: "numeric",
  });
}

function fmtBudget(n: number): string {
  if (n >= 1_00_00_000) return `₹${(n / 1_00_00_000).toFixed(2)}Cr`;
  if (n >= 1_00_000) return `₹${(n / 1_00_000).toFixed(1)}L`;
  if (n >= 1_000) return `₹${(n / 1_000).toFixed(0)}k`;
  return `₹${n}`;
}

export function ProjectsPage() {
  const [view, setView] = useState<"grid" | "list">("grid");
  const [showNew, setShowNew] = useState(false);
  const qc = useQueryClient();
  const confirm = useConfirm();
  const isStaff = useIsStaff();

  const listFn = useServerFn(listProjects);
  const createFn = useServerFn(createProject);
  const updateFn = useServerFn(updateProject);
  const deleteFn = useServerFn(deleteProject);

  const { data: projects = [], isLoading } = useQuery({
    queryKey: ["projects"],
    queryFn: () => listFn(),
  });

  const invalidate = () => qc.invalidateQueries({ queryKey: ["projects"] });

  const createMut = useMutation({
    mutationFn: (input: {
      name: string;
      type: string;
      event_date: string | null;
      team_size: number;
      budget_inr: number;
      status: string;
      accent: string;
      notes?: string | null;
    }) => createFn({ data: input }),
    onSuccess: () => {
      invalidate();
      setShowNew(false);
    },
    onError: (err: unknown) => {
      toast.error(err instanceof Error ? err.message : "Could not create the project.");
    },
  });

  const updateMut = useMutation({
    mutationFn: (input: { id: string; progress?: number; status?: string }) =>
      updateFn({ data: input }),
    onSuccess: invalidate,
  });

  const deleteMut = useMutation({
    mutationFn: (id: string) => deleteFn({ data: { id } }),
    onSuccess: () => {
      invalidate();
      toast.success("Project deleted.");
    },
    onError: (err: unknown) => {
      // Without this the delete failed silently — the card just stayed put with
      // no feedback, which read as "delete does nothing" (bug report #10).
      toast.error(err instanceof Error ? err.message : "Could not delete the project.");
    },
  });

  const totals = useMemo(() => {
    const total = projects.reduce((s, p) => s + Number(p.budget_inr || 0), 0);
    const active = projects.filter(
      (p) => p.status !== "Completed" && p.status !== "Cancelled",
    ).length;
    const team = projects.reduce((s, p) => s + (p.team_size || 0), 0);
    return { total, active, team };
  }, [projects]);

  return (
    <Layout activePath="/app/projects" breadcrumb={["Studio", "Projects"]}>
      <div className="mb-8 flex items-end justify-between">
        <div>
          <h1 className="text-4xl font-semibold tracking-tight">Projects</h1>
          <p className="mt-2 text-sm text-white/50">
            {totals.active} active · {fmtBudget(totals.total)} in flight · {totals.team} team{" "}
            {totals.team === 1 ? "member" : "members"} allocated
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex rounded-xl border border-[var(--op-line-strong)] bg-white/5 p-1">
            <button
              onClick={() => setView("grid")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs ${
                view === "grid" ? "bg-white text-black" : "text-white/60"
              }`}
            >
              <LayoutGrid className="h-3.5 w-3.5" />
              Board
            </button>
            <button
              onClick={() => setView("list")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs ${
                view === "list" ? "bg-white text-black" : "text-white/60"
              }`}
            >
              <List className="h-3.5 w-3.5" />
              List
            </button>
          </div>
          <button
            onClick={() => setShowNew(true)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-white px-3 py-2 text-xs font-medium text-black"
          >
            <Plus className="h-3.5 w-3.5" />
            New project
          </button>
        </div>
      </div>

      {isLoading ? (
        <div className="flex items-center justify-center py-24 text-white/50">
          <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Loading projects…
        </div>
      ) : projects.length === 0 ? (
        <EmptyState onCreate={() => setShowNew(true)} />
      ) : view === "grid" ? (
        <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
          {projects.map((p, i) => (
            <ProjectCard
              key={p.id}
              p={p}
              i={i}
              onProgress={(progress) => updateMut.mutate({ id: p.id, progress })}
              onStatus={(status) => updateMut.mutate({ id: p.id, status })}
              onDelete={
                isStaff
                  ? undefined
                  : async () => {
                      if (
                        await confirm({
                          title: `Delete "${p.name}"?`,
                          confirmLabel: "Delete",
                          destructive: true,
                        })
                      )
                        deleteMut.mutate(p.id);
                    }
              }
            />
          ))}
        </div>
      ) : (
        <div className="overflow-hidden rounded-3xl border border-[var(--op-line-strong)] bg-white/[0.02]">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-[var(--op-line-strong)] text-[11px] uppercase tracking-widest text-white/40">
              <tr>
                <th className="py-3 pl-6">Project</th>
                <th className="py-3">Type</th>
                <th className="py-3">Event Date</th>
                <th className="py-3">Budget</th>
                <th className="py-3">Status</th>
                <th className="py-3">Progress</th>
                <th className="py-3 pr-6 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--op-line-strong)]">
              {projects.map((p) => (
                <tr key={p.id} className="hover:bg-white/[0.02]">
                  <td className="py-4 pl-6">
                    <Link
                      to="/app/projects/$projectId"
                      params={{ projectId: p.id }}
                      className="font-medium hover:underline flex items-center gap-2"
                    >
                      <span className={`h-2.5 w-2.5 rounded-full bg-gradient-to-br ${p.accent}`} />
                      {p.name}
                    </Link>
                  </td>
                  <td className="py-4 text-white/70">{p.type}</td>
                  <td className="py-4 text-white/70">{fmtDate(p.event_date)}</td>
                  <td className="py-4 font-mono">{fmtBudget(p.budget_inr)}</td>
                  <td className="py-4">
                    <span className="rounded-md border border-[var(--op-line-strong)] bg-white/5 px-2 py-0.5 text-xs">
                      {p.status}
                    </span>
                  </td>
                  <td className="py-4">
                    <div className="flex items-center gap-2">
                      <div className="h-1.5 w-24 overflow-hidden rounded-full bg-white/10">
                        <div
                          className="h-full bg-white transition-all"
                          style={{ width: `${p.progress}%` }}
                        />
                      </div>
                      <span className="text-xs text-white/50">{p.progress}%</span>
                    </div>
                  </td>
                  <td className="py-4 pr-6 text-right">
                    {!isStaff && (
                      <button
                        onClick={async () => {
                          if (
                            await confirm({
                              title: `Delete "${p.name}"?`,
                              confirmLabel: "Delete",
                              destructive: true,
                            })
                          )
                            deleteMut.mutate(p.id);
                        }}
                        className="rounded-lg p-1.5 text-white/40 hover:bg-white/10 hover:text-white"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {showNew && (
        <NewProjectModal
          onClose={() => setShowNew(false)}
          onSubmit={(v) => createMut.mutate(v)}
          submitting={createMut.isPending}
        />
      )}
    </Layout>
  );
}

function ProjectCard({
  p,
  i,
  onProgress,
  onStatus,
  onDelete,
}: {
  p: ProjectRow;
  i: number;
  onProgress: (v: number) => void;
  onStatus: (v: string) => void;
  /** Omitted for staff — the delete button is hidden when absent. */
  onDelete?: () => void;
}) {
  const days = daysUntil(p.event_date);

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: i * 0.03 }}
      className="group relative flex flex-col justify-between overflow-hidden rounded-3xl border border-[var(--op-line-strong)] bg-white/[0.02] p-6 transition hover:border-white/20 hover:bg-white/[0.04]"
    >
      {/* Decorative corner glow. pointer-events-none is essential: it sits over the
          top-right action area (status select + delete), and without it this blob
          swallowed clicks so the delete button never fired. */}
      <div
        className={`pointer-events-none absolute -right-16 -top-16 h-36 w-36 rounded-full bg-gradient-to-br ${p.accent} opacity-10 blur-2xl transition group-hover:opacity-20`}
      />

      <div>
        <div className="flex items-start justify-between">
          <span className="rounded-md border border-[var(--op-line-strong)] bg-white/5 px-2 py-0.5 text-[11px] uppercase tracking-wider text-white/70">
            {p.type}
          </span>
          <div className="flex items-center gap-1">
            <select
              value={p.status}
              onChange={(e) => onStatus(e.target.value)}
              className="rounded-lg border border-[var(--op-line-strong)] bg-white/5 px-2 py-1 text-xs text-white/70 outline-none"
            >
              {STATUSES.map((s) => (
                <option key={s} value={s} className="bg-neutral-900">
                  {s}
                </option>
              ))}
            </select>
            <button
              onClick={onDelete}
              className={`rounded-lg p-1.5 text-white/40 hover:bg-white/10 hover:text-white ${onDelete ? "" : "hidden"}`}
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        <Link
          to="/app/projects/$projectId"
          params={{ projectId: p.id }}
          className="mt-4 block text-xl font-medium tracking-tight hover:underline"
        >
          {p.name}
        </Link>

        <div className="mt-4 flex flex-wrap items-center gap-3 text-xs text-white/60">
          <span className="inline-flex items-center gap-1">
            <Calendar className="h-3.5 w-3.5" />
            {fmtDate(p.event_date)}
          </span>
          {days !== null && (
            <span
              className={`rounded-md px-1.5 py-0.5 text-[10px] font-medium ${
                days < 0
                  ? "bg-white/5 text-white/40"
                  : days < 14
                    ? "bg-rose-500/20 text-rose-300"
                    : days < 45
                      ? "bg-amber-500/20 text-amber-300"
                      : "bg-emerald-500/20 text-emerald-300"
              }`}
            >
              {days < 0 ? `${Math.abs(days)}d ago` : days === 0 ? "Today" : `in ${days}d`}
            </span>
          )}
        </div>
      </div>

      <div className="mt-6 border-t border-[var(--op-line-strong)] pt-4">
        <div className="flex items-center justify-between text-xs">
          <span className="text-white/50">Progress</span>
          <span className="font-mono text-white/70">{p.progress}%</span>
        </div>
        <input
          type="range"
          min={0}
          max={100}
          value={p.progress}
          onChange={(e) => onProgress(Number(e.target.value))}
          className="mt-2 h-1.5 w-full cursor-pointer appearance-none rounded-full bg-white/10 accent-white"
        />

        <div className="mt-4 flex items-center justify-between text-xs">
          <span className="font-mono text-white/90">{fmtBudget(p.budget_inr)}</span>
          <Link
            to="/app/projects/$projectId"
            params={{ projectId: p.id }}
            className="text-white/50 hover:text-white"
          >
            Open workspace →
          </Link>
        </div>
      </div>
    </motion.div>
  );
}

function EmptyState({ onCreate }: { onCreate: () => void }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-3xl border border-dashed border-white/10 bg-white/[0.02] py-24 text-center">
      <Heart className="h-10 w-10 text-white/20" />
      <div className="mt-4 text-lg font-medium">No projects yet</div>
      <p className="mt-1 max-w-md text-sm text-white/50">
        Create your first wedding project to start tracking timeline, team, and budget.
      </p>
      <button
        onClick={onCreate}
        className="mt-6 inline-flex items-center gap-1.5 rounded-xl bg-white px-4 py-2 text-xs font-medium text-black"
      >
        <Plus className="h-3.5 w-3.5" />
        New project
      </button>
    </div>
  );
}

function NewProjectModal({
  onClose,
  onSubmit,
  submitting,
}: {
  onClose: () => void;
  onSubmit: (v: {
    name: string;
    type: string;
    event_date: string | null;
    team_size: number;
    budget_inr: number;
    status: string;
    accent: string;
    notes?: string;
  }) => void;
  submitting: boolean;
}) {
  const [name, setName] = useState("");
  const [type, setType] = useState("Wedding");
  const [eventDate, setEventDate] = useState("");
  // Empty until the studio types a price. A pre-filled 5,00,000 used to be saved on every
  // project and shown to the couple as "Balance Due ₹5,90,000" (QA 24 Dec, ISSUE-009).
  const [budgetInput, setBudgetInput] = useState("");
  const budget = Math.max(0, Number(budgetInput) || 0);
  const [gstType, setGstType] = useState<"exclusive" | "inclusive" | "none">("exclusive");
  const [gstRate, setGstRate] = useState<number>(18);
  const [status, setStatus] = useState("Planning");
  const [accent, setAccent] = useState(ACCENTS[0]);

  // Real-time tax breakdown
  const taxAmount =
    gstType === "none"
      ? 0
      : gstType === "inclusive"
        ? Math.round((budget - budget / (1 + gstRate / 100)) * 100) / 100
        : Math.round(budget * (gstRate / 100) * 100) / 100;

  const totalPayable =
    gstType === "inclusive" ? budget : gstType === "exclusive" ? budget + taxAmount : budget;

  const baseAmount =
    gstType === "inclusive" ? Math.round((budget / (1 + gstRate / 100)) * 100) / 100 : budget;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm">
      <div className="w-full max-w-lg rounded-3xl border border-[var(--op-line-strong)] bg-neutral-950 p-6 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between">
          <div className="text-lg font-medium text-white">New project</div>
          <button onClick={onClose} className="text-white/50 hover:text-white">
            <X className="h-4 w-4" />
          </button>
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!name.trim()) return;

            const notesData = {
              legacyText: "",
              // Placeholder only — createProject overwrites this with a strong, unique,
              // server-generated PIN. Never persist "0000" as a shared default (F2).
              client_pin: "",
              schedule: [],
              quote_url: "",
              deliverables: [],
              gst_type: gstType,
              gst_rate: gstType === "none" ? 0 : gstRate,
              gst_amount: taxAmount,
              payments: {
                total_amount: budget,
                tax_pct: gstType === "none" ? 0 : gstRate,
                gst_type: gstType,
                gst_amount: taxAmount,
                splits: [],
              },
            };

            onSubmit({
              name: name.trim(),
              type,
              event_date: eventDate || null,
              team_size: 1, // Single team for Creator
              budget_inr: budget,
              status,
              accent,
              notes: JSON.stringify(notesData),
            });
          }}
          className="mt-5 space-y-4"
        >
          <Field label="Couple / project name">
            <input
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Aarav × Sneha"
              className="w-full rounded-xl border border-[var(--op-line-strong)] bg-white/5 px-3 py-2 text-sm text-white outline-none focus:border-white/30"
            />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Type">
              <select
                value={type}
                onChange={(e) => setType(e.target.value)}
                className="w-full rounded-xl border border-[var(--op-line-strong)] bg-white/5 px-3 py-2 text-sm text-white outline-none"
              >
                {TYPES.map((t) => (
                  <option key={t} value={t} className="bg-neutral-900">
                    {t}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Event date">
              <input
                type="date"
                value={eventDate}
                onChange={(e) => setEventDate(e.target.value)}
                className="w-full rounded-xl border border-[var(--op-line-strong)] bg-white/5 px-3 py-2 text-sm text-white outline-none"
              />
            </Field>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <Field label="Budget (₹)">
              <input
                type="number"
                min={0}
                // step="any" — a budget is any rupee amount, not a multiple of 5000. The old
                // step={5000} made values like 2000 "invalid" and surfaced the browser's cryptic
                // native "nearest valid values are 0 and 5000" popup instead of accepting them.
                step="any"
                value={budgetInput}
                placeholder="e.g. 250000"
                onChange={(e) => setBudgetInput(e.target.value)}
                className="w-full rounded-xl border border-[var(--op-line-strong)] bg-white/5 px-3 py-2 text-sm text-white outline-none"
              />
            </Field>

            <Field label="GST Tax Mode">
              <select
                value={gstType}
                onChange={(e) => setGstType(e.target.value as any)}
                className="w-full rounded-xl border border-[var(--op-line-strong)] bg-white/5 px-3 py-2 text-sm text-white outline-none"
              >
                <option value="exclusive" className="bg-neutral-900">
                  GST Exclusive (+ Tax)
                </option>
                <option value="inclusive" className="bg-neutral-900">
                  GST Inclusive (Tax Included)
                </option>
                <option value="none" className="bg-neutral-900">
                  No GST (0%)
                </option>
              </select>
            </Field>
          </div>

          {gstType !== "none" && (
            <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-3.5 space-y-2.5">
              <div className="flex items-center justify-between">
                <label className="text-[11px] uppercase tracking-widest text-white/50">
                  GST Rate (%)
                </label>
                <div className="flex gap-1.5">
                  {[18, 12, 5, 0].map((rate) => (
                    <button
                      key={rate}
                      type="button"
                      onClick={() => setGstRate(rate)}
                      className={`px-2 py-0.5 rounded text-[10px] font-bold transition ${
                        gstRate === rate
                          ? "bg-indigo-600 text-white shadow-sm"
                          : "bg-white/5 hover:bg-white/10 text-white/60"
                      }`}
                    >
                      {rate}%
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={gstRate}
                  onChange={(e) => setGstRate(Math.max(0, Math.min(100, Number(e.target.value))))}
                  className="w-24 rounded-xl border border-white/10 bg-white/5 px-3 py-1.5 text-xs text-white outline-none focus:border-indigo-500 font-mono"
                />
                <span className="text-xs text-white/40">% Tax applied to project financials</span>
              </div>

              <div className="pt-2 border-t border-white/5 flex items-center justify-between text-xs text-white/60">
                <span>
                  Base:{" "}
                  <strong className="text-white font-mono">
                    ₹{baseAmount.toLocaleString("en-IN")}
                  </strong>
                </span>
                <span>
                  GST ({gstRate}%):{" "}
                  <strong className="text-indigo-300 font-mono">
                    ₹{taxAmount.toLocaleString("en-IN")}
                  </strong>
                </span>
                <span>
                  Total:{" "}
                  <strong className="text-emerald-400 font-mono">
                    ₹{totalPayable.toLocaleString("en-IN")}
                  </strong>
                </span>
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <Field label="Status">
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value)}
                className="w-full rounded-xl border border-[var(--op-line-strong)] bg-white/5 px-3 py-2 text-sm text-white outline-none"
              >
                {STATUSES.map((s) => (
                  <option key={s} value={s} className="bg-neutral-900">
                    {s}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Accent">
              <div className="flex flex-wrap gap-2 pt-1">
                {ACCENTS.map((a) => (
                  <button
                    key={a}
                    type="button"
                    onClick={() => setAccent(a)}
                    className={`h-7 w-7 rounded-lg bg-gradient-to-br ${a} ${
                      accent === a ? "ring-2 ring-white" : ""
                    }`}
                  />
                ))}
              </div>
            </Field>
          </div>
          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-[var(--op-line-strong)] px-3 py-2 text-xs text-white/70 hover:bg-white/5"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || !name.trim()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-white px-4 py-2 text-xs font-medium text-black hover:bg-neutral-200 disabled:opacity-50"
            >
              {submitting ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Plus className="h-3.5 w-3.5" />
              )}
              Create project
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <div className="mb-1 text-[11px] uppercase tracking-widest text-white/40">{label}</div>
      {children}
    </label>
  );
}
