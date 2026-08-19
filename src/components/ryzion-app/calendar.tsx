import { useEffect, useMemo, useState } from "react";
import { motion } from "motion/react";
import { Layout, useIsStaff } from "./shell";
import { ChevronLeft, ChevronRight, Plus, MapPin, Loader2, Trash2, X } from "lucide-react";
import { useServerFn } from "@tanstack/react-start";
import { listEvents, createEvent, deleteEvent, type CalendarEvent } from "@/lib/calendar.functions";

const DOW = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const TYPE_COLOR: Record<CalendarEvent["event_type"], string> = {
  wedding: "bg-amber-300/20 text-amber-100 border-amber-300/40",
  shoot: "bg-rose-400/20 text-rose-100 border-rose-400/30",
  meeting: "bg-[var(--op-brand)]/25 text-[#a8bcff] border-[var(--op-brand)]/40",
  call: "bg-sky-400/20 text-sky-100 border-sky-400/40",
  delivery: "bg-fuchsia-400/20 text-fuchsia-100 border-fuchsia-400/30",
  other: "bg-white/10 text-white/70 border-white/15",
};

function startOfMonth(d: Date) {
  return new Date(d.getFullYear(), d.getMonth(), 1);
}
function addMonths(d: Date, n: number) {
  return new Date(d.getFullYear(), d.getMonth() + n, 1);
}
function sameDay(a: Date, b: Date) {
  return a.toDateString() === b.toDateString();
}
function fmtInputLocal(d: Date) {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

export function CalendarPage() {
  const isStaff = useIsStaff();
  const list = useServerFn(listEvents);
  const create = useServerFn(createEvent);
  const remove = useServerFn(deleteEvent);

  const [cursor, setCursor] = useState<Date>(startOfMonth(new Date()));
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [showNew, setShowNew] = useState(false);
  const [selectedDay, setSelectedDay] = useState<Date | null>(null);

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
        if (alive) setEvents(rows);
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [list, monthStart, monthEnd]);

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
      const d = new Date(e.starts_at);
      const k = d.toDateString();
      const arr = m.get(k) ?? [];
      arr.push(e);
      m.set(k, arr);
    }
    return m;
  }, [events]);

  const today = new Date();
  const todayEvents = events
    .filter((e) => sameDay(new Date(e.starts_at), today))
    .sort((a, b) => a.starts_at.localeCompare(b.starts_at));

  const monthLabel = cursor.toLocaleString(undefined, { month: "long", year: "numeric" });

  async function handleCreate(
    payload: Parameters<typeof createEvent>[0] extends undefined
      ? never
      : {
          title: string;
          event_type: CalendarEvent["event_type"];
          starts_at: string;
          location?: string;
        },
  ) {
    const row = await create({ data: payload });
    setEvents((prev) => [...prev, row].sort((a, b) => a.starts_at.localeCompare(b.starts_at)));
    setShowNew(false);
  }

  async function handleDelete(id: string) {
    await remove({ data: { id } });
    setEvents((prev) => prev.filter((e) => e.id !== id));
  }

  return (
    <Layout activePath="/app/calendar" breadcrumb={["Studio", "Calendar"]}>
      <div className="mb-8 flex items-end justify-between">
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
              className="rounded-lg p-1.5 text-white/60 hover:text-white"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
          <button
            onClick={() => {
              setSelectedDay(new Date());
              setShowNew(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-xl bg-white px-3 py-2 text-xs font-medium text-black"
          >
            <Plus className="h-3.5 w-3.5" />
            Event
          </button>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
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
              const isToday = day ? sameDay(day, today) : false;
              const evts = day ? (byDay.get(day.toDateString()) ?? []) : [];
              return (
                <motion.button
                  key={i}
                  disabled={!day}
                  onClick={() => {
                    if (day) {
                      setSelectedDay(day);
                      setShowNew(true);
                    }
                  }}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  transition={{ delay: i * 0.005 }}
                  className={`min-h-[112px] border-b border-r border-white/5 p-2 text-left transition ${!day ? "bg-white/[0.01]" : "hover:bg-white/[0.04]"}`}
                >
                  {day && (
                    <>
                      <div
                        className={`mb-1 inline-flex h-6 w-6 items-center justify-center rounded-full text-xs ${isToday ? "bg-[var(--op-brand)] text-white" : "text-white/60"}`}
                      >
                        {day.getDate()}
                      </div>
                      <div className="space-y-1">
                        {evts.slice(0, 3).map((e) => (
                          <div
                            key={e.id}
                            className={`truncate rounded-md border px-1.5 py-1 text-[10px] ${TYPE_COLOR[e.event_type]}`}
                          >
                            <span className="opacity-70">
                              {e.all_day
                                ? "All day"
                                : new Date(e.starts_at).toLocaleTimeString([], {
                                    hour: "2-digit",
                                    minute: "2-digit",
                                  })}
                            </span>{" "}
                            · {e.title}
                          </div>
                        ))}
                        {evts.length > 3 && (
                          <div className="text-[10px] text-white/40">+{evts.length - 3} more</div>
                        )}
                      </div>
                    </>
                  )}
                </motion.button>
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
            {loading ? (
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
                  <div key={e.id} className="group flex items-start gap-3">
                    <div className="w-12 text-right text-[11px] text-white/40">
                      {e.all_day
                        ? "All day"
                        : new Date(e.starts_at).toLocaleTimeString([], {
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                    </div>
                    <div className="min-w-0 flex-1 rounded-xl border border-[var(--op-line-strong)] bg-white/[0.03] p-3">
                      <div className="flex items-center justify-between gap-2">
                        <div className="truncate text-sm">{e.title}</div>
                        {!isStaff && (
                          <button
                            onClick={() => handleDelete(e.id)}
                            className="opacity-0 transition group-hover:opacity-100"
                            aria-label="Delete"
                          >
                            <Trash2 className="h-3.5 w-3.5 text-white/40 hover:text-rose-300" />
                          </button>
                        )}
                      </div>
                      {e.location && (
                        <div className="mt-0.5 inline-flex items-center gap-1 text-[11px] text-white/40">
                          <MapPin className="h-3 w-3" /> {e.location}
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {showNew && (
        <NewEventModal
          initialDate={selectedDay ?? new Date()}
          onClose={() => setShowNew(false)}
          onSubmit={handleCreate}
        />
      )}
    </Layout>
  );
}

function NewEventModal({
  initialDate,
  onClose,
  onSubmit,
}: {
  initialDate: Date;
  onClose: () => void;
  onSubmit: (p: {
    title: string;
    event_type: CalendarEvent["event_type"];
    starts_at: string;
    location?: string;
  }) => Promise<void>;
}) {
  const seed = new Date(initialDate);
  seed.setHours(10, 0, 0, 0);
  const [title, setTitle] = useState("");
  const [type, setType] = useState<CalendarEvent["event_type"]>("meeting");
  const [when, setWhen] = useState(fmtInputLocal(seed));
  const [location, setLocation] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) return setErr("Title is required");
    setBusy(true);
    setErr(null);
    try {
      await onSubmit({
        title: title.trim(),
        event_type: type,
        starts_at: new Date(when).toISOString(),
        location: location.trim() || undefined,
      });
    } catch (e2) {
      setErr(e2 instanceof Error ? e2.message : "Failed to create");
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
        onClick={(e) => e.stopPropagation()}
        onSubmit={submit}
        className="w-full max-w-md space-y-4 rounded-2xl border border-white/10 bg-[#0b0d12] p-6"
      >
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-medium">New event</h2>
          <button type="button" onClick={onClose}>
            <X className="h-4 w-4 text-white/50" />
          </button>
        </div>
        <div className="space-y-3">
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Title"
            className="w-full rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-sm outline-none focus:border-[var(--op-brand)]"
          />
          <div className="grid grid-cols-2 gap-3">
            <select
              value={type}
              onChange={(e) => setType(e.target.value as CalendarEvent["event_type"])}
              className="rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-sm"
            >
              <option value="meeting">Meeting</option>
              <option value="shoot">Shoot</option>
              <option value="wedding">Wedding</option>
              <option value="call">Call</option>
              <option value="delivery">Delivery</option>
              <option value="other">Other</option>
            </select>
            <input
              type="datetime-local"
              value={when}
              onChange={(e) => setWhen(e.target.value)}
              className="rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-sm"
            />
          </div>
          <input
            value={location}
            onChange={(e) => setLocation(e.target.value)}
            placeholder="Location (optional)"
            className="w-full rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-sm outline-none focus:border-[var(--op-brand)]"
          />
        </div>
        {err && <div className="text-xs text-rose-300">{err}</div>}
        <div className="flex justify-end gap-2">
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
            {busy && <Loader2 className="h-3 w-3 animate-spin" />} Create event
          </button>
        </div>
      </form>
    </div>
  );
}
