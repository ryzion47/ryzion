import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { toast } from "sonner";
import { Layout, useIsStaff } from "./shell";
import {
  ChevronLeft,
  ChevronRight,
  Plus,
  MapPin,
  Loader2,
  Trash2,
  X,
  FolderOpen,
} from "lucide-react";
import { useServerFn } from "@tanstack/react-start";
import {
  listEvents,
  createEvent,
  updateEvent,
  deleteEvent,
  type CalendarEvent,
} from "@/lib/calendar.functions";
import { useConfirm } from "@/components/ui/confirm";
import { useModalA11y } from "@/hooks/use-modal-a11y";

const DOW = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const TYPE_COLOR: Record<CalendarEvent["event_type"], string> = {
  wedding: "bg-amber-300/20 text-amber-100 border-amber-300/40",
  shoot: "bg-rose-400/20 text-rose-100 border-rose-400/30",
  meeting: "bg-[var(--op-brand)]/25 text-[#a8bcff] border-[var(--op-brand)]/40",
  call: "bg-sky-400/20 text-sky-100 border-sky-400/40",
  delivery: "bg-fuchsia-400/20 text-fuchsia-100 border-fuchsia-400/30",
  other: "bg-white/10 text-white/70 border-white/15",
};
const TYPES: { value: CalendarEvent["event_type"]; label: string }[] = [
  { value: "meeting", label: "Meeting" },
  { value: "shoot", label: "Shoot" },
  { value: "wedding", label: "Wedding" },
  { value: "call", label: "Call" },
  { value: "delivery", label: "Delivery" },
  { value: "other", label: "Other" },
];

function startOfMonth(d: Date) {
  return new Date(d.getFullYear(), d.getMonth(), 1);
}
function addMonths(d: Date, n: number) {
  return new Date(d.getFullYear(), d.getMonth() + n, 1);
}
function sameDay(a: Date, b: Date) {
  return a.toDateString() === b.toDateString();
}
const pad = (n: number) => String(n).padStart(2, "0");
function fmtInputLocal(d: Date) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
function fmtInputDate(d: Date) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
function timeLabel(e: CalendarEvent) {
  return e.all_day
    ? "All day"
    : new Date(e.starts_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}
const byStart = (a: CalendarEvent, b: CalendarEvent) => a.starts_at.localeCompare(b.starts_at);

type EventDraft = {
  title: string;
  event_type: CalendarEvent["event_type"];
  starts_at: string;
  all_day: boolean;
  location?: string | null;
  description?: string | null;
};

export function CalendarPage() {
  const isStaff = useIsStaff();
  const confirm = useConfirm();
  const list = useServerFn(listEvents);
  const create = useServerFn(createEvent);
  const update = useServerFn(updateEvent);
  const remove = useServerFn(deleteEvent);

  const [cursor, setCursor] = useState<Date>(startOfMonth(new Date()));
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [todayEvents, setTodayEvents] = useState<CalendarEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [todayLoading, setTodayLoading] = useState(true);
  // null = closed; { event } = open an existing event; { day } = new event on that day.
  const [dialog, setDialog] = useState<{ event?: CalendarEvent; day?: Date } | null>(null);

  const monthStart = cursor;
  const monthEnd = useMemo(
    () => new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1),
    [cursor],
  );

  useEffect(() => {
    let alive = true;
    setLoading(true);
    list({ data: { from: monthStart.toISOString(), to: monthEnd.toISOString() } })
      .then((rows) => {
        if (alive) setEvents(rows.filter((e) => new Date(e.starts_at) < monthEnd));
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [list, monthStart, monthEnd]);

  // Today has its own fetch: it read the visible month, so paging to another month emptied it
  // (QA 25 Dec, ISSUE-060).
  const loadToday = useCallback(() => {
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    const end = new Date(start);
    end.setDate(end.getDate() + 1);
    return list({ data: { from: start.toISOString(), to: end.toISOString() } })
      .then((rows) => setTodayEvents(rows.filter((e) => new Date(e.starts_at) < end).sort(byStart)))
      .finally(() => setTodayLoading(false));
  }, [list]);
  useEffect(() => {
    loadToday();
  }, [loadToday]);

  const grid = useMemo(() => {
    // First cell = Monday. JS getDay(): Sun=0..Sat=6. Convert to Mon=0..Sun=6.
    const firstDow = (monthStart.getDay() + 6) % 7;
    const cells: (Date | null)[] = Array.from({ length: firstDow }, () => null);
    const daysInMonth = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 0).getDate();
    for (let d = 1; d <= daysInMonth; d++)
      cells.push(new Date(cursor.getFullYear(), cursor.getMonth(), d));
    while (cells.length % 7 !== 0) cells.push(null);
    return cells;
  }, [monthStart, cursor]);

  const byDay = useMemo(() => {
    const m = new Map<string, CalendarEvent[]>();
    for (const e of events) {
      const k = new Date(e.starts_at).toDateString();
      const arr = m.get(k) ?? [];
      arr.push(e);
      m.set(k, arr);
    }
    return m;
  }, [events]);

  const today = new Date();
  const monthLabel = cursor.toLocaleString(undefined, { month: "long", year: "numeric" });

  /** Keep the month grid and the Today panel in step after any change. */
  const applyChange = (row: CalendarEvent | null, removedId?: string) => {
    const inMonth = (e: CalendarEvent) => {
      const t = new Date(e.starts_at);
      return t >= monthStart && t < monthEnd;
    };
    setEvents((prev) => {
      const rest = prev.filter((e) => e.id !== (row?.id ?? removedId));
      return row && inMonth(row) ? [...rest, row].sort(byStart) : rest;
    });
    loadToday();
  };

  async function handleSave(draft: EventDraft, existing?: CalendarEvent) {
    const row = existing
      ? await update({ data: { id: existing.id, ...draft } })
      : await create({ data: draft });
    applyChange(row);
    setDialog(null);
    toast.success(existing ? "Event updated" : "Event added");
  }

  async function handleDelete(e: CalendarEvent) {
    const ok = await confirm({
      title: `Delete "${e.title}"?`,
      description: "It is removed from the calendar. This can't be undone.",
      confirmLabel: "Delete event",
      destructive: true,
    });
    if (!ok) return;
    try {
      await remove({ data: { id: e.id } });
      applyChange(null, e.id);
      setDialog(null);
      toast.success("Event deleted");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't delete the event");
    }
  }

  return (
    <Layout activePath="/app/calendar" breadcrumb={["Studio", "Calendar"]}>
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-4xl font-semibold tracking-tight">{monthLabel}</h1>
          <p className="mt-2 text-sm text-white/50">
            {loading
              ? "Loading…"
              : `${events.length} event${events.length === 1 ? "" : "s"} this month`}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1 rounded-xl border border-[var(--op-line-strong)] bg-white/5 p-1">
            <button
              onClick={() => setCursor((c) => addMonths(c, -1))}
              aria-label="Previous month"
              className="rounded-lg p-1.5 text-white/60 hover:text-white"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              onClick={() => setCursor(startOfMonth(new Date()))}
              className="rounded-lg px-2 py-1 text-xs text-white/70"
            >
              Today
            </button>
            <button
              onClick={() => setCursor((c) => addMonths(c, 1))}
              aria-label="Next month"
              className="rounded-lg p-1.5 text-white/60 hover:text-white"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
          <button
            onClick={() => setDialog({ day: new Date() })}
            className="inline-flex items-center gap-1.5 rounded-xl bg-white px-3 py-2 text-xs font-medium text-black"
          >
            <Plus className="h-3.5 w-3.5" />
            Event
          </button>
        </div>
      </div>

      {/* The Today panel sits beside the month only from 1280px; at 1024 it squeezed the grid
          until event names were cut to a letter or two (ISSUE-060). */}
      <div className="grid gap-6 xl:grid-cols-[1fr_340px]">
        <div className="overflow-hidden rounded-3xl border border-[var(--op-line-strong)] bg-white/[0.03] backdrop-blur-xl">
          <div className="grid grid-cols-7 border-b border-white/5 text-[11px] uppercase tracking-widest text-white/40">
            {DOW.map((d) => (
              <div key={d} className="px-3 py-3">
                {d}
              </div>
            ))}
          </div>
          <div className="grid grid-cols-7">
            {grid.map((day, i) => {
              if (!day) {
                return (
                  <div
                    key={i}
                    className="min-h-[112px] border-b border-r border-white/5 bg-white/[0.01]"
                  />
                );
              }
              const isToday = sameDay(day, today);
              const evts = byDay.get(day.toDateString()) ?? [];
              const dayLabel = day.toLocaleDateString(undefined, { day: "numeric", month: "long" });
              return (
                // The empty part of a day adds an event; each event opens its details. The whole
                // cell used to be one "New event" button, so events couldn't be opened (ISSUE-060).
                <div
                  key={i}
                  onClick={(e) => {
                    if (e.target === e.currentTarget) setDialog({ day });
                  }}
                  className="group relative min-h-[112px] min-w-0 cursor-pointer border-b border-r border-white/5 p-2 text-left transition hover:bg-white/[0.04]"
                >
                  <div className="mb-1 flex items-center justify-between">
                    <span
                      className={`inline-flex h-6 w-6 items-center justify-center rounded-full text-xs ${isToday ? "bg-[var(--op-brand)] text-white" : "text-white/60"}`}
                    >
                      {day.getDate()}
                    </span>
                    <button
                      onClick={() => setDialog({ day })}
                      aria-label={`New event on ${dayLabel}`}
                      className="rounded p-0.5 text-white/30 opacity-0 transition hover:text-white focus:opacity-100 group-hover:opacity-100"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <div className="space-y-1">
                    {evts.slice(0, 3).map((e) => (
                      <button
                        key={e.id}
                        onClick={() => setDialog({ event: e })}
                        title={`${timeLabel(e)} · ${e.title}`}
                        className={`block w-full truncate rounded-md border px-1.5 py-1 text-left text-[10px] hover:brightness-125 ${TYPE_COLOR[e.event_type]}`}
                      >
                        {e.title}
                        <span className="hidden opacity-70 2xl:inline"> · {timeLabel(e)}</span>
                      </button>
                    ))}
                    {evts.length > 3 && (
                      <button
                        onClick={() => setDialog({ event: evts[3] })}
                        className="text-[10px] text-white/40 hover:text-white/70"
                      >
                        +{evts.length - 3} more
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="space-y-5">
          <div className="rounded-3xl border border-[var(--op-line-strong)] bg-white/[0.03] p-5 backdrop-blur-xl">
            <div className="mb-4 flex items-center justify-between">
              <div>
                <div className="text-xs uppercase tracking-widest text-white/40">Today</div>
                <div className="text-lg font-medium">
                  {today.toLocaleDateString(undefined, {
                    weekday: "short",
                    day: "numeric",
                    month: "short",
                  })}
                </div>
              </div>
              <span className="rounded-full border border-[var(--op-line-strong)] bg-white/5 px-2 py-0.5 text-[10px]">
                {todayEvents.length} event{todayEvents.length === 1 ? "" : "s"}
              </span>
            </div>
            {todayLoading ? (
              <div className="flex items-center gap-2 text-xs text-white/40">
                <Loader2 className="h-3 w-3 animate-spin" /> Loading…
              </div>
            ) : todayEvents.length === 0 ? (
              <div className="rounded-xl border border-dashed border-white/10 p-4 text-center text-xs text-white/40">
                Nothing scheduled today.
              </div>
            ) : (
              <div className="space-y-3">
                {todayEvents.map((e) => (
                  <button
                    key={e.id}
                    onClick={() => setDialog({ event: e })}
                    className="flex w-full items-start gap-3 text-left"
                  >
                    <div className="w-12 shrink-0 text-right text-[11px] text-white/40">
                      {timeLabel(e)}
                    </div>
                    <div className="min-w-0 flex-1 rounded-xl border border-[var(--op-line-strong)] bg-white/[0.03] p-3 hover:bg-white/[0.06]">
                      <div className="truncate text-sm">{e.title}</div>
                      {e.location && (
                        <div className="mt-0.5 inline-flex items-center gap-1 text-[11px] text-white/40">
                          <MapPin className="h-3 w-3" /> {e.location}
                        </div>
                      )}
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {dialog && (
        <EventModal
          event={dialog.event}
          initialDate={dialog.day ?? new Date()}
          canDelete={!isStaff}
          onClose={() => setDialog(null)}
          onSave={(draft) => handleSave(draft, dialog.event)}
          onDelete={dialog.event ? () => handleDelete(dialog.event!) : undefined}
        />
      )}
    </Layout>
  );
}

/** New event, or an existing one to read, change or delete. */
function EventModal({
  event,
  initialDate,
  canDelete,
  onClose,
  onSave,
  onDelete,
}: {
  event?: CalendarEvent;
  initialDate: Date;
  canDelete: boolean;
  onClose: () => void;
  onSave: (draft: EventDraft) => Promise<void>;
  onDelete?: () => void;
}) {
  const seed = event ? new Date(event.starts_at) : new Date(initialDate);
  if (!event) seed.setHours(10, 0, 0, 0);
  const [title, setTitle] = useState(event?.title ?? "");
  const [type, setType] = useState<CalendarEvent["event_type"]>(event?.event_type ?? "meeting");
  const [allDay, setAllDay] = useState(event?.all_day ?? false);
  const [when, setWhen] = useState(fmtInputLocal(seed));
  const [day, setDay] = useState(fmtInputDate(seed));
  const [location, setLocation] = useState(event?.location ?? "");
  const [description, setDescription] = useState(event?.description ?? "");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const { ref: formRef, dialogProps } = useModalA11y<HTMLFormElement>(true, onClose, {
    labelledBy: "event-dialog-title",
  });

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) return setErr("Title is required");
    const startsAt = allDay ? new Date(`${day}T00:00:00`) : new Date(when);
    if (Number.isNaN(startsAt.getTime())) return setErr("Pick a date");
    setBusy(true);
    setErr(null);
    try {
      await onSave({
        title: title.trim(),
        event_type: type,
        starts_at: startsAt.toISOString(),
        all_day: allDay,
        location: location.trim() || null,
        description: description.trim() || null,
      });
    } catch (e2) {
      setErr(e2 instanceof Error ? e2.message : "Couldn't save the event");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <form
        ref={formRef}
        {...dialogProps}
        onClick={(e) => e.stopPropagation()}
        onSubmit={submit}
        className="w-full max-w-md space-y-4 rounded-2xl border border-white/10 bg-[#0b0d12] p-6 outline-none"
      >
        <div className="flex items-center justify-between">
          <h2 id="event-dialog-title" className="text-lg font-medium">
            {event ? "Event" : "New event"}
          </h2>
          <button type="button" onClick={onClose} aria-label="Close">
            <X className="h-4 w-4 text-white/50" />
          </button>
        </div>
        <div className="space-y-3">
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Title"
            aria-label="Title"
            className="w-full rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-sm outline-none focus:border-[var(--op-brand)]"
          />
          <div className="grid grid-cols-2 gap-3">
            <select
              value={type}
              onChange={(e) => setType(e.target.value as CalendarEvent["event_type"])}
              aria-label="Type"
              className="rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-sm"
            >
              {TYPES.map((t) => (
                <option key={t.value} value={t.value}>
                  {t.label}
                </option>
              ))}
            </select>
            {allDay ? (
              <input
                type="date"
                value={day}
                onChange={(e) => setDay(e.target.value)}
                aria-label="Date"
                className="rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-sm"
              />
            ) : (
              <input
                type="datetime-local"
                value={when}
                onChange={(e) => setWhen(e.target.value)}
                aria-label="Date and time"
                className="rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-sm"
              />
            )}
          </div>
          <label className="flex items-center gap-2 text-xs text-white/60">
            <input
              type="checkbox"
              checked={allDay}
              onChange={(e) => {
                const on = e.target.checked;
                if (on) setDay(when.slice(0, 10));
                else setWhen(`${day}T10:00`);
                setAllDay(on);
              }}
            />
            All day
          </label>
          <input
            value={location}
            onChange={(e) => setLocation(e.target.value)}
            placeholder="Location (optional)"
            aria-label="Location"
            className="w-full rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-sm outline-none focus:border-[var(--op-brand)]"
          />
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Notes (optional)"
            aria-label="Notes"
            rows={2}
            className="w-full resize-none rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-sm outline-none focus:border-[var(--op-brand)]"
          />
          {event?.project_id && (
            <Link
              to="/app/projects/$projectId"
              params={{ projectId: event.project_id }}
              className="inline-flex items-center gap-1.5 text-xs text-[#a8bcff] hover:underline"
            >
              <FolderOpen className="h-3.5 w-3.5" /> Open the project
            </Link>
          )}
        </div>
        {err && (
          <div role="alert" className="text-xs text-rose-300">
            {err}
          </div>
        )}
        <div className="flex items-center justify-between gap-2">
          <div>
            {event && canDelete && onDelete && (
              <button
                type="button"
                onClick={onDelete}
                className="inline-flex items-center gap-1.5 rounded-lg px-2 py-2 text-xs text-rose-300 hover:bg-rose-500/10"
              >
                <Trash2 className="h-3.5 w-3.5" /> Delete
              </button>
            )}
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-white/10 px-3 py-2 text-xs text-white/70"
            >
              Cancel
            </button>
            <button
              disabled={busy}
              className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3 py-2 text-xs font-medium text-black disabled:opacity-50"
            >
              {busy && <Loader2 className="h-3 w-3 animate-spin" />}{" "}
              {event ? "Save changes" : "Create event"}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
