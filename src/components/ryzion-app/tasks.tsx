import { useState } from "react";
import { motion } from "motion/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Layout, useIsStaff } from "./shell";
import {
  Plus,
  Filter,
  Clock,
  Flag,
  GripVertical,
  X,
  Loader2,
  Circle,
  CheckCircle2,
} from "lucide-react";
import {
  listTasks,
  createTask,
  moveTask,
  updateTask,
  deleteTask,
  type Task,
  type TaskStatus,
  type TaskPriority,
} from "@/lib/tasks.functions";
import { useConfirm } from "@/components/ui/confirm";
import { A11yDialog } from "@/components/ui/a11y-dialog";

// Labels only. The stored values stay backlog/in_progress/review/done because they are
// pinned by a CHECK constraint on tasks.status (20260717001945); renaming the value would
// need a migration plus a backfill for a change that is purely what the user reads.
const COLUMNS: { id: TaskStatus; name: string; tint: string }[] = [
  { id: "backlog", name: "New", tint: "bg-white/5" },
  { id: "in_progress", name: "In progress", tint: "bg-[var(--op-brand)]/10" },
  { id: "review", name: "Review", tint: "bg-amber-400/10" },
  { id: "done", name: "Delivered", tint: "bg-emerald-400/10" },
];

const PRIO_STYLE: Record<TaskPriority, string> = {
  high: "bg-rose-400/15 text-rose-200 border-rose-400/30",
  med: "bg-amber-300/15 text-amber-200 border-amber-300/30",
  low: "bg-white/5 text-white/60 border-[var(--op-line-strong)]",
};

function formatDue(iso: string | null, done = false) {
  if (!iso) return "No due";
  // A delivered task isn't overdue any more (QA 24 Dec, ISSUE-017): just show its date.
  if (done) {
    return new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
  }
  const d = new Date(iso);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const diff = Math.round((d.getTime() - today.getTime()) / 86400000);
  if (diff === 0) return "Today";
  if (diff === 1) return "Tomorrow";
  if (diff < 0) return `${Math.abs(diff)}d overdue`;
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

export function TasksPage() {
  const qc = useQueryClient();
  const confirm = useConfirm();
  const isStaff = useIsStaff();
  const listFn = useServerFn(listTasks);
  const createFn = useServerFn(createTask);
  const moveFn = useServerFn(moveTask);
  const updateFn = useServerFn(updateTask);
  const deleteFn = useServerFn(deleteTask);

  const { data: tasks = [], isLoading } = useQuery({
    queryKey: ["tasks"],
    queryFn: () => listFn(),
  });

  const invalidate = () => qc.invalidateQueries({ queryKey: ["tasks"] });

  const createMut = useMutation({
    mutationFn: (v: {
      title: string;
      priority: TaskPriority;
      status: TaskStatus;
      due_date?: string | null;
      assignee?: string | null;
      notes?: string | null;
    }) => createFn({ data: v }),
    onSuccess: invalidate,
  });
  const moveMut = useMutation({
    mutationFn: (v: { id: string; status: TaskStatus; position: number }) => moveFn({ data: v }),
    // Optimistically move the card in the cache so it jumps columns instantly instead of
    // waiting for the server round-trip + refetch — that lag was the "drag-and-drop is slow"
    // report. The refetch in onSettled reconciles the authoritative order afterwards.
    onMutate: async (v) => {
      await qc.cancelQueries({ queryKey: ["tasks"] });
      const prev = qc.getQueryData<Task[]>(["tasks"]);
      qc.setQueryData<Task[]>(["tasks"], (old = []) =>
        old.map((t) => (t.id === v.id ? { ...t, status: v.status } : t)),
      );
      return { prev };
    },
    onError: (_err, _v, ctx) => {
      if (ctx?.prev) qc.setQueryData(["tasks"], ctx.prev);
    },
    onSettled: invalidate,
  });
  const deleteMut = useMutation({
    mutationFn: (id: string) => deleteFn({ data: { id } }),
    onSuccess: invalidate,
  });
  // Editing an existing task: title, status, priority, due date, assignee, notes (ISSUE-016).
  const updateMut = useMutation({
    mutationFn: (v: { id: string } & TaskFields) => updateFn({ data: v }),
    onSuccess: invalidate,
  });
  const toggleDone = useMutation({
    mutationFn: (t: Task) =>
      updateFn({ data: { id: t.id, status: t.status === "done" ? "backlog" : "done" } }),
    onSuccess: invalidate,
  });

  const [dragId, setDragId] = useState<string | null>(null);
  const [showNew, setShowNew] = useState(false);
  const [editing, setEditing] = useState<Task | null>(null);

  const byCol = (s: TaskStatus) => tasks.filter((t) => t.status === s);
  const total = tasks.length;
  const dueThisWeek = tasks.filter((t) => {
    if (!t.due_date || t.status === "done") return false;
    const d = new Date(t.due_date).getTime();
    return d - Date.now() < 7 * 86400000 && d + 86400000 > Date.now();
  }).length;
  const overdue = tasks.filter(
    (t) =>
      t.due_date && t.status !== "done" && new Date(t.due_date).getTime() < Date.now() - 86400000,
  ).length;

  return (
    <Layout activePath="/app/tasks" breadcrumb={["Studio", "Tasks"]}>
      <div className="mb-8 flex items-end justify-between">
        <div>
          <h1 className="text-4xl font-semibold tracking-tight">Tasks</h1>
          <p className="mt-2 text-sm text-white/50">
            {isLoading
              ? "Loading…"
              : `${total} task${total === 1 ? "" : "s"} · ${dueThisWeek} due this week · ${overdue} overdue`}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--op-line-strong)] bg-white/5 px-3 py-2 text-xs opacity-60"
            disabled
          >
            <Filter className="h-3.5 w-3.5" />
            Filter
          </button>
          <button
            onClick={() => setShowNew(true)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-white px-3 py-2 text-xs font-medium text-black hover:bg-white/90"
          >
            <Plus className="h-3.5 w-3.5" />
            Task
          </button>
        </div>
      </div>

      {/* Two columns at tablet/laptop width, four from 1280px: at 1024 four columns were ~130px,
          titles wrapped a word per line and the avatar hung outside its card (ISSUE-064). */}
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        {COLUMNS.map((c) => {
          const items = byCol(c.id);
          return (
            <div
              key={c.id}
              onDragOver={(e) => {
                e.preventDefault();
              }}
              onDrop={(e) => {
                e.preventDefault();
                if (dragId) {
                  moveMut.mutate({ id: dragId, status: c.id, position: items.length });
                  setDragId(null);
                }
              }}
              className={`rounded-2xl border border-[var(--op-line-strong)] ${c.tint} p-4 backdrop-blur-xl`}
            >
              <div className="mb-3 flex items-center justify-between">
                <h2 className="inline-flex items-center gap-2 text-sm font-medium">
                  {c.name}
                  <span className="rounded-full bg-white/10 px-1.5 text-[10px] text-white/70">
                    {items.length}
                  </span>
                </h2>
                <button
                  onClick={() => {
                    setShowNew(true);
                    setDefaultStatus(c.id);
                  }}
                  className="text-white/40 hover:text-white"
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
              </div>
              <div className="min-h-[8px] space-y-2">
                {items.map((t) => (
                  <motion.div
                    key={t.id}
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.12 }}
                    draggable
                    onDragStart={() => setDragId(t.id)}
                    className="group cursor-grab rounded-xl border border-[var(--op-line-strong)] bg-black/20 p-3 backdrop-blur transition hover:border-white/20 active:cursor-grabbing"
                  >
                    <div className="flex items-start gap-2">
                      <GripVertical className="mt-0.5 h-3.5 w-3.5 text-white/30 opacity-0 transition group-hover:opacity-100" />
                      <div className="min-w-0 flex-1">
                        {/* Done is its own tick box. Clicking the title used to flip a task to
                            Delivered and back with no warning (QA 24 Dec, ISSUE-016). */}
                        <div className="flex items-start gap-2">
                          <button
                            type="button"
                            onClick={() => toggleDone.mutate(t)}
                            aria-label={
                              t.status === "done"
                                ? `Mark "${t.title}" not done`
                                : `Mark "${t.title}" done`
                            }
                            title={t.status === "done" ? "Mark not done" : "Mark done"}
                            className="mt-px shrink-0 text-white/40 transition hover:text-emerald-300"
                          >
                            {t.status === "done" ? (
                              <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                            ) : (
                              <Circle className="h-4 w-4" />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditing(t)}
                            title="Open to edit"
                            aria-label={`Edit "${t.title}"`}
                            className={`text-left text-sm font-medium leading-snug hover:underline decoration-white/30 underline-offset-2 ${t.status === "done" ? "line-through text-white/40" : ""}`}
                          >
                            {t.title}
                          </button>
                        </div>
                        {t.notes && (
                          <div className="mt-1 line-clamp-2 text-[11px] text-white/40">
                            {t.notes}
                          </div>
                        )}
                        <div className="mt-3 flex flex-wrap items-center justify-between gap-1.5">
                          <span
                            className={`inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5 text-[10px] ${PRIO_STYLE[t.priority]}`}
                          >
                            <Flag className="h-2.5 w-2.5" />
                            {t.priority}
                          </span>
                          <div className="flex min-w-0 flex-wrap items-center gap-1.5 text-[10px] text-white/50">
                            <Clock className="h-3 w-3 shrink-0" />
                            {formatDue(t.due_date, t.status === "done")}
                            {t.assignee && (
                              <span
                                title={t.assignee}
                                className="ml-1 inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[var(--op-brand)] to-purple-500 px-1 text-[9px] font-semibold text-white"
                              >
                                {t.assignee.slice(0, 2).toUpperCase()}
                              </span>
                            )}
                            {!isStaff && (
                              <button
                                onClick={async () => {
                                  if (
                                    await confirm({
                                      title: "Delete task?",
                                      confirmLabel: "Delete",
                                      destructive: true,
                                    })
                                  )
                                    deleteMut.mutate(t.id);
                                }}
                                aria-label={`Delete "${t.title}"`}
                                // Always visible on touch screens, where there is no hover.
                                className="ml-1 rounded p-0.5 text-white/30 opacity-60 transition hover:text-white/80 lg:opacity-0 lg:group-hover:opacity-100"
                              >
                                <X className="h-3 w-3" />
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  </motion.div>
                ))}
                {!isLoading && items.length === 0 && (
                  <div className="rounded-xl border border-dashed border-white/10 p-4 text-center text-[11px] text-white/30">
                    Drop tasks here
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {showNew && (
        <TaskModal
          defaultStatus={defaultStatusRef}
          submitting={createMut.isPending}
          onClose={() => setShowNew(false)}
          onSave={async (v) => {
            await createMut.mutateAsync(v);
            setShowNew(false);
          }}
        />
      )}
      {editing && (
        <TaskModal
          key={editing.id}
          initial={editing}
          defaultStatus={editing.status}
          submitting={updateMut.isPending}
          onClose={() => setEditing(null)}
          onSave={async (v) => {
            await updateMut.mutateAsync({ id: editing.id, ...v });
            setEditing(null);
          }}
        />
      )}
    </Layout>
  );
}

// Simple module-scoped mutable ref for the "+" column-specific new task shortcut.
let defaultStatusRef: TaskStatus = "backlog";
function setDefaultStatus(s: TaskStatus) {
  defaultStatusRef = s;
}

type TaskFields = {
  title: string;
  priority: TaskPriority;
  status: TaskStatus;
  due_date?: string | null;
  assignee?: string | null;
  notes?: string | null;
};

/** New task, or (with `initial`) the edit view of an existing one. */
function TaskModal({
  initial,
  defaultStatus,
  submitting,
  onClose,
  onSave,
}: {
  initial?: Task;
  defaultStatus: TaskStatus;
  submitting: boolean;
  onClose: () => void;
  onSave: (v: TaskFields) => Promise<void>;
}) {
  const [title, setTitle] = useState(initial?.title ?? "");
  const [priority, setPriority] = useState<TaskPriority>(initial?.priority ?? "med");
  const [status, setStatus] = useState<TaskStatus>(initial?.status ?? defaultStatus);
  // <input type="date"> wants YYYY-MM-DD; the stored value may carry a time.
  const [due, setDue] = useState<string>(initial?.due_date?.slice(0, 10) ?? "");
  const [assignee, setAssignee] = useState<string>(initial?.assignee ?? "");
  const [notes, setNotes] = useState<string>(initial?.notes ?? "");

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur">
      <A11yDialog
        onClose={onClose}
        label="Task"
        className="w-full max-w-md rounded-2xl border border-[var(--op-line-strong)] bg-[#0e1220] p-5 shadow-2xl outline-none"
      >
        <div className="mb-4 flex items-center justify-between">
          <h3 className="text-base font-medium">{initial ? "Edit task" : "New task"}</h3>
          <button onClick={onClose} className="rounded p-1 text-white/50 hover:text-white">
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="space-y-3">
          <Field label="Title">
            <input
              autoFocus
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Confirm florist quote"
              className="mt-1.5 w-full h-9 rounded-lg bg-white/[0.03] border border-[var(--op-line-strong)] text-[13px] px-2.5 outline-none placeholder:text-white/25 focus:border-white/25"
            />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Priority">
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as TaskPriority)}
                className="mt-1.5 w-full h-9 rounded-lg bg-white/[0.03] border border-[var(--op-line-strong)] text-[13px] px-2.5 outline-none focus:border-white/25"
              >
                <option value="low" className="bg-neutral-900">
                  Low
                </option>
                <option value="med" className="bg-neutral-900">
                  Medium
                </option>
                <option value="high" className="bg-neutral-900">
                  High
                </option>
              </select>
            </Field>
            <Field label="Status">
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as TaskStatus)}
                className="mt-1.5 w-full h-9 rounded-lg bg-white/[0.03] border border-[var(--op-line-strong)] text-[13px] px-2.5 outline-none focus:border-white/25"
              >
                {COLUMNS.map((c) => (
                  <option key={c.id} value={c.id} className="bg-neutral-900">
                    {c.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Due date">
              <input
                type="date"
                value={due}
                onChange={(e) => setDue(e.target.value)}
                className="mt-1.5 w-full h-9 rounded-lg bg-white/[0.03] border border-[var(--op-line-strong)] text-[13px] px-2.5 outline-none focus:border-white/25"
              />
            </Field>
            <Field label="Assignee">
              <input
                value={assignee}
                onChange={(e) => setAssignee(e.target.value)}
                placeholder="Initials"
                className="mt-1.5 w-full h-9 rounded-lg bg-white/[0.03] border border-[var(--op-line-strong)] text-[13px] px-2.5 outline-none placeholder:text-white/25 focus:border-white/25"
              />
            </Field>
          </div>
          <Field label="Notes">
            <textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={3}
              className="mt-1.5 w-full rounded-lg bg-white/[0.03] border border-[var(--op-line-strong)] text-[13px] p-2.5 outline-none focus:border-white/25"
            />
          </Field>
        </div>
        <div className="mt-5 flex justify-end gap-2">
          <button
            onClick={onClose}
            className="rounded-lg border border-[var(--op-line-strong)] bg-white/5 px-3 py-2 text-xs"
          >
            Cancel
          </button>
          <button
            disabled={!title.trim() || submitting}
            onClick={() =>
              onSave({
                title: title.trim(),
                priority,
                status,
                due_date: due || null,
                assignee: assignee.trim() || null,
                notes: notes.trim() || null,
              })
            }
            className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3 py-2 text-xs font-medium text-black disabled:opacity-50"
          >
            {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            {initial ? "Save changes" : "Create task"}
          </button>
        </div>
      </A11yDialog>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="text-[11px] uppercase tracking-widest text-white/40">{label}</span>
      {children}
    </label>
  );
}
