/**
 * Staff punch in / punch out card.
 *
 * Self-hiding: renders nothing unless the signed-in user is a linked staff member. On the
 * Growth plan it shows a live clock-in/clock-out button and today's times; below Growth it
 * shows an upgrade note. The server (punchInOut) is the real gate — this is the surface.
 */

import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Clock, LogIn, LogOut, Loader2, Lock } from "lucide-react";
import { getMyAttendanceToday, punchInOut } from "@/lib/team.functions";

type Today = Awaited<ReturnType<typeof getMyAttendanceToday>>;

function fmtTime(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "—";
  return d.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });
}

export function StaffPunchCard() {
  const getToday = useServerFn(getMyAttendanceToday);
  const punch = useServerFn(punchInOut);
  const [state, setState] = useState<Today | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const refresh = () => {
    getToday()
      .then((r) => setState(r))
      .catch(() => setState({ linked: false }))
      .finally(() => setLoading(false));
  };
  useEffect(refresh, [getToday]);

  // Not a staff account (or still loading the first time) → render nothing.
  if (loading || !state || !state.linked) return null;

  const punchedIn = !!state.checkInAt;
  const punchedOut = !!state.checkOutAt;

  const doPunch = async (action: "in" | "out") => {
    setBusy(true);
    try {
      await punch({ data: { action } });
      toast.success(action === "in" ? "Punched in" : "Punched out");
      refresh();
    } catch (e: any) {
      toast.error(e?.message || "Punch failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mb-6 rounded-3xl border border-[var(--op-line-strong)] bg-white/[0.03] p-5 backdrop-blur-xl">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--op-brand)]/15 text-[#a8bcff]">
            <Clock className="h-5 w-5" />
          </div>
          <div>
            <div className="text-sm font-semibold text-white/90">Attendance</div>
            <div className="text-[11px] text-white/50">
              In: <span className="text-white/80">{fmtTime(state.checkInAt)}</span> · Out:{" "}
              <span className="text-white/80">{fmtTime(state.checkOutAt)}</span>
            </div>
          </div>
        </div>

        {!state.punchEnabled ? (
          <div className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-[11px] text-white/50">
            <Lock className="h-3.5 w-3.5" /> Punch-in is a Growth-plan feature
          </div>
        ) : punchedOut ? (
          <span className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-400/20 bg-emerald-400/10 px-3 py-2 text-[11px] font-medium text-emerald-200">
            Shift complete for today
          </span>
        ) : (
          <button
            onClick={() => doPunch(punchedIn ? "out" : "in")}
            disabled={busy}
            className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold transition disabled:opacity-50 ${
              punchedIn
                ? "bg-rose-500/90 text-white hover:bg-rose-500"
                : "bg-white text-black hover:bg-white/90"
            }`}
          >
            {busy ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : punchedIn ? (
              <LogOut className="h-4 w-4" />
            ) : (
              <LogIn className="h-4 w-4" />
            )}
            {punchedIn ? "Punch out" : "Punch in"}
          </button>
        )}
      </div>
    </div>
  );
}
