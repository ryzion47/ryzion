import { motion } from "motion/react";
import { Layout } from "./shell";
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
    }) => createFn({ data: input }),
    onSuccess: () => {
      invalidate();
      setShowNew(false);
    },
    // Without this the dialog just sat there when the server refused. The plan
    // cap ("Your FREE plan allows 1 event") is the common case and the user has
    // no way to guess it — keep the dialog open so nothing they typed is lost.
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
    onSuccess: invalidate,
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
            {totals.active} active · {fmtBudget(totals.total)} in flight · {totals.team} team
            members allocated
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
              onDelete={() => {
                if (confirm(`Delete "${p.name}"?`)) deleteMut.mutate(p.id);
              }}
            />
          ))}
        </div>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-[var(--op-line-strong)] bg-white/[0.03] backdrop-blur-xl">
          <table className="w-full text-sm">
            <thead className="bg-white/[0.03] text-[11px] uppercase tracking-widest text-white/40">
              <tr>
                <th className="px-5 py-3 text-left font-medium">Project</th>
                <th className="px-5 py-3 text-left font-medium">Type</th>
                <th className="px-5 py-3 text-left font-medium">Event date</th>
                <th className="px-5 py-3 text-left font-medium">Progress</th>
                <th className="px-5 py-3 text-left font-medium">Team</th>
                <th className="px-5 py-3 text-left font-medium">Budget</th>
                <th className="px-5 py-3 text-left font-medium">Status</th>
                <th className="px-5 py-3" />
              </tr>
            </thead>
            <tbody>
              {projects.map((p) => (
                <tr key={p.id} className="border-t border-white/5 transition hover:bg-white/[0.03]">
                  <td className="px-5 py-3">
                    <Link
                      to="/app/projects/$projectId"
                      params={{ projectId: p.id }}
                      className="flex items-center gap-2 hover:underline"
                    >
                      <span
                        className={`inline-flex h-7 w-7 items-center justify-center rounded-lg bg-gradient-to-br ${p.accent}`}
                      >
                        <Heart className="h-3.5 w-3.5 text-black/70" />
                      </span>
                      <span className="font-medium">{p.name}</span>
                    </Link>
                  </td>
                  <td className="px-5 py-3 text-white/60">{p.type}</td>
                  <td className="px-5 py-3 text-white/60">{fmtDate(p.event_date)}</td>
                  <td className="px-5 py-3">
                    <div className="flex items-center gap-2">
                      <div className="h-1.5 w-24 overflow-hidden rounded-full bg-white/5">
                        <div
                          className={`h-full bg-gradient-to-r ${p.accent}`}
                          style={{ width: `${p.progress}%` }}
                        />
                      </div>
                      <span className="text-xs text-white/60">{p.progress}%</span>
                    </div>
                  </td>
                  <td className="px-5 py-3 text-white/60">{p.team_size}</td>
                  <td className="px-5 py-3 text-white/60">{fmtBudget(Number(p.budget_inr))}</td>
                  <td className="px-5 py-3">
                    <select
                      value={p.status}
                      onChange={(e) => updateMut.mutate({ id: p.id, status: e.target.value })}
                      className="rounded-full border border-[var(--op-line-strong)] bg-white/5 px-2 py-0.5 text-[10px] text-white/80"
                    >
                      {STATUSES.map((s) => (
                        <option key={s} value={s} className="bg-neutral-900">
                          {s}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="px-5 py-3 text-right">
                    <button
                      onClick={() => confirm(`Delete "${p.name}"?`) && deleteMut.mutate(p.id)}
                      className="text-white/40 hover:text-rose-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="mt-8 grid gap-5 md:grid-cols-3">
        <InsightCard
          icon={Sparkles}
          title="AI Milestone Planner"
          body="Auto-generate a timeline from event date, guest count, and vendor list — available in the AI Studio."
        />
        <InsightCard
          icon={Calendar}
          title="Upcoming events"
          body={
            projects
              .filter((p) => {
                const d = daysUntil(p.event_date);
                return d !== null && d >= 0 && d <= 30;
              })
              .slice(0, 3)
              .map((p) => `${p.name} · ${daysUntil(p.event_date)}d`)
              .join(" · ") || "No events in the next 30 days."
          }
        />
        <InsightCard
          icon={Users}
          title="Team allocation"
          body={`${totals.team} allocations across ${totals.active} active projects.`}
        />
      </div>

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
  onProgress: (n: number) => void;
  onStatus: (s: string) => void;
  onDelete: () => void;
}) {
  const [menu, setMenu] = useState(false);
  const days = daysUntil(p.event_date);
  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: i * 0.04 }}
      className="group relative overflow-hidden rounded-3xl border border-[var(--op-line-strong)] bg-white/[0.03] p-6 backdrop-blur-xl transition hover:border-white/20 hover:bg-white/[0.05]"
    >
      <div
        className={`absolute -top-24 -right-24 h-56 w-56 rounded-full bg-gradient-to-br ${p.accent} opacity-20 blur-3xl transition group-hover:opacity-40`}
      />
      <div className="relative">
        <div className="flex items-start justify-between">
          <Link
            to="/app/projects/$projectId"
            params={{ projectId: p.id }}
            className="flex items-center gap-2 hover:underline"
          >
            <span
              className={`inline-flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br ${p.accent} text-black/70`}
            >
              <Heart className="h-4 w-4" />
            </span>
            <div>
              <div className="text-sm font-medium">{p.name}</div>
              <div className="text-[11px] text-white/40">{p.type}</div>
            </div>
          </Link>
          <div className="relative">
            <button
              className="text-white/40 hover:text-white/70"
              onClick={() => setMenu((v) => !v)}
            >
              <MoreHorizontal className="h-4 w-4" />
            </button>
            {menu && (
              <div className="absolute right-0 top-6 z-10 w-40 overflow-hidden rounded-xl border border-[var(--op-line-strong)] bg-neutral-950 py-1 text-xs shadow-2xl">
                {STATUSES.map((s) => (
                  <button
                    key={s}
                    onClick={() => {
                      onStatus(s);
                      setMenu(false);
                    }}
                    className="block w-full px-3 py-1.5 text-left text-white/70 hover:bg-white/5"
                  >
                    {s}
                  </button>
                ))}
                <button
                  onClick={() => {
                    setMenu(false);
                    onDelete();
                  }}
                  className="block w-full border-t border-white/5 px-3 py-1.5 text-left text-rose-400 hover:bg-white/5"
                >
                  Delete project
                </button>
              </div>
            )}
          </div>
        </div>
        <div className="mt-5 flex items-center gap-4 text-xs text-white/50">
          <span className="inline-flex items-center gap-1">
            <Calendar className="h-3.5 w-3.5" />
            {fmtDate(p.event_date)}
          </span>
          {days !== null && (
            <span className="inline-flex items-center gap-1">
              <Clock className="h-3.5 w-3.5" />
              {days >= 0 ? `${days}d left` : `${-days}d ago`}
            </span>
          )}
          <span className="inline-flex items-center gap-1">
            <Users className="h-3.5 w-3.5" />
            {p.team_size}
          </span>
        </div>
        <div className="mt-5">
          <div className="flex items-center justify-between text-[11px] text-white/50">
            <span>Progress</span>
            <span className="text-white/80">{p.progress}%</span>
          </div>
          <input
            type="range"
            min={0}
            max={100}
            value={p.progress}
            onChange={(e) => onProgress(Number(e.target.value))}
            className="mt-2 w-full accent-white"
          />
        </div>
        <div className="mt-5 flex items-center justify-between border-t border-white/5 pt-4">
          <span className="text-xs text-white/50">{fmtBudget(Number(p.budget_inr))} budget</span>
          <span className="rounded-full border border-[var(--op-line-strong)] bg-white/5 px-2 py-0.5 text-[10px] text-white/70">
            {p.status}
          </span>
        </div>
      </div>
    </motion.div>
  );
}

function InsightCard({
  icon: Icon,
  title,
  body,
}: {
  icon: typeof Sparkles;
  title: string;
  body: string;
}) {
  return (
    <div className="rounded-2xl border border-[var(--op-line-strong)] bg-white/[0.03] p-5 backdrop-blur-xl">
      <Icon className="h-4 w-4 text-[var(--op-brand)]" />
      <div className="mt-3 text-sm font-medium">{title}</div>
      <div className="mt-1 text-xs leading-relaxed text-white/50">{body}</div>
    </div>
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
  }) => void;
  submitting: boolean;
}) {
  const [name, setName] = useState("");
  const [type, setType] = useState("Wedding");
  const [eventDate, setEventDate] = useState("");
  const [team, setTeam] = useState(2);
  const [budget, setBudget] = useState(500_000);
  const [status, setStatus] = useState("Planning");
  const [accent, setAccent] = useState(ACCENTS[0]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm">
      <div className="w-full max-w-lg rounded-3xl border border-[var(--op-line-strong)] bg-neutral-950 p-6">
        <div className="flex items-center justify-between">
          <div className="text-lg font-medium">New project</div>
          <button onClick={onClose} className="text-white/50 hover:text-white">
            <X className="h-4 w-4" />
          </button>
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!name.trim()) return;
            onSubmit({
              name: name.trim(),
              type,
              event_date: eventDate || null,
              team_size: team,
              budget_inr: budget,
              status,
              accent,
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
              className="w-full rounded-xl border border-[var(--op-line-strong)] bg-white/5 px-3 py-2 text-sm outline-none focus:border-white/30"
            />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Type">
              <select
                value={type}
                onChange={(e) => setType(e.target.value)}
                className="w-full rounded-xl border border-[var(--op-line-strong)] bg-white/5 px-3 py-2 text-sm outline-none"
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
                className="w-full rounded-xl border border-[var(--op-line-strong)] bg-white/5 px-3 py-2 text-sm outline-none"
              />
            </Field>
            <Field label="Team size">
              <input
                type="number"
                min={0}
                value={team}
                onChange={(e) => setTeam(Number(e.target.value))}
                className="w-full rounded-xl border border-[var(--op-line-strong)] bg-white/5 px-3 py-2 text-sm outline-none"
              />
            </Field>
            <Field label="Budget (₹)">
              <input
                type="number"
                min={0}
                step={10000}
                value={budget}
                onChange={(e) => setBudget(Number(e.target.value))}
                className="w-full rounded-xl border border-[var(--op-line-strong)] bg-white/5 px-3 py-2 text-sm outline-none"
              />
            </Field>
            <Field label="Status">
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value)}
                className="w-full rounded-xl border border-[var(--op-line-strong)] bg-white/5 px-3 py-2 text-sm outline-none"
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
              className="rounded-xl border border-[var(--op-line-strong)] px-3 py-2 text-xs text-white/70"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || !name.trim()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-white px-4 py-2 text-xs font-medium text-black disabled:opacity-50"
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
