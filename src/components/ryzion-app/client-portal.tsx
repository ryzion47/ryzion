import { useEffect, useMemo, useState } from "react";
import { motion } from "motion/react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Layout } from "./shell";
import {
  Heart, CheckCircle2, Clock, FileText, Image as ImageIcon, CreditCard,
  Users, MapPin, Calendar, Download, ChevronDown,
} from "lucide-react";
import { getUpcomingWeddings, getCrmBoard } from "@/lib/crm.functions";
import { getFinanceOverview } from "@/lib/finance.functions";
import { listInvites } from "@/lib/invites.functions";

function useCountdown(date: string | null | undefined) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  if (!date) return null;
  const target = new Date(date + "T00:00:00").getTime();
  const diff = Math.max(0, target - now);
  const days = Math.floor(diff / 86400000);
  const hours = Math.floor((diff % 86400000) / 3600000);
  const mins = Math.floor((diff % 3600000) / 60000);
  const secs = Math.floor((diff % 60000) / 1000);
  return { days, hours, mins, secs };
}

function inr(n: number | null | undefined) {
  const v = Number(n ?? 0);
  if (v >= 100000) return `₹${(v / 100000).toFixed(v >= 1000000 ? 1 : 2)}L`;
  return `₹${v.toLocaleString("en-IN")}`;
}

export function ClientPortalPage() {
  const upcomingFn = useServerFn(getUpcomingWeddings);
  const boardFn = useServerFn(getCrmBoard);
  const financeFn = useServerFn(getFinanceOverview);
  const invitesFn = useServerFn(listInvites);

  const { data: upcoming } = useQuery({ queryKey: ["client-upcoming"], queryFn: () => upcomingFn() });
  const { data: board } = useQuery({ queryKey: ["client-board"], queryFn: () => boardFn() });
  const { data: finance } = useQuery({ queryKey: ["client-finance"], queryFn: () => financeFn({ data: {} } as any) });
  const { data: invites } = useQuery({ queryKey: ["client-invites"], queryFn: () => invitesFn() });

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const featured = useMemo(() => {
    const list = upcoming ?? [];
    if (!list.length) return null;
    return list.find((l) => l.id === selectedId) ?? list[0];
  }, [upcoming, selectedId]);

  const lead = useMemo(() => {
    if (!featured || !board) return null;
    return board.leads.find((l) => l.id === featured.id) ?? null;
  }, [featured, board]);

  const cd = useCountdown(featured?.wedding_date ?? null);

  const milestones = useMemo(() => {
    if (!board || !lead) return [];
    const stages = [...board.stages].sort((a, b) => a.position - b.position);
    const currentIdx = stages.findIndex((s) => s.id === lead.stage_id);
    return stages.map((s, i) => ({
      title: s.name,
      done: currentIdx > -1 && i < currentIdx,
      active: i === currentIdx,
      color: s.color,
    }));
  }, [board, lead]);

  const clientInvoices = useMemo(() => {
    if (!finance || !featured) return [];
    const name = featured.couple_name.toLowerCase();
    return finance.invoices.filter((i) => i.client_name.toLowerCase().includes(name.split(/[×&]/)[0].trim()));
  }, [finance, featured]);

  const paid = clientInvoices.filter((i) => i.status === "paid").reduce((a, i) => a + Number(i.amount) + Number(i.tax_amount), 0);
  const due = clientInvoices.filter((i) => i.status !== "paid" && i.status !== "void").reduce((a, i) => a + Number(i.amount) + Number(i.tax_amount), 0);
  const nextDue = clientInvoices.filter((i) => i.status === "sent" || i.status === "overdue").sort((a, b) => new Date(a.due_date ?? 0).getTime() - new Date(b.due_date ?? 0).getTime())[0];

  const clientInvites = useMemo(() => {
    if (!invites || !featured) return [];
    const key = featured.couple_name.toLowerCase().split(/[×&]/)[0].trim();
    return invites.filter((i: any) => (i.couple_name ?? "").toLowerCase().includes(key));
  }, [invites, featured]);

  const coupleName = featured?.couple_name ?? "No wedding selected";
  const [first, second] = coupleName.split(/\s*[×&]\s*/);
  const cityLabel = featured?.city ?? "—";
  const done = milestones.filter((m) => m.done).length;
  const total = milestones.length || 1;

  return (
    <Layout activePath="/app/client" breadcrumb={["Portal", coupleName]}>
      {/* Wedding selector */}
      {(upcoming?.length ?? 0) > 0 && (
        <div className="mb-4 flex items-center gap-2">
          <label className="text-xs uppercase tracking-widest text-white/40">Viewing</label>
          <div className="relative">
            <select
              value={featured?.id ?? ""}
              onChange={(e) => setSelectedId(e.target.value)}
              className="appearance-none rounded-lg border border-[var(--op-line-strong)] bg-white/[0.03] px-3 py-1.5 pr-8 text-xs text-white outline-none"
            >
              {upcoming?.map((u) => (
                <option key={u.id} value={u.id} className="bg-[var(--op-bg)]">
                  {u.couple_name} · {new Date(u.wedding_date!).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}
                </option>
              ))}
            </select>
            <ChevronDown className="pointer-events-none absolute right-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-white/40" />
          </div>
        </div>
      )}

      <div className="mb-8 overflow-hidden rounded-3xl border border-[var(--op-line-strong)] bg-gradient-to-br from-[var(--op-brand)]/15 via-purple-500/10 to-rose-400/10 p-8 backdrop-blur-xl">
        <div className="flex flex-wrap items-end justify-between gap-6">
          <div>
            <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3 py-1 text-[11px] backdrop-blur">
              <Heart className="h-3 w-3 fill-rose-400 text-rose-400" /> Client portal
            </div>
            <h1 className="text-5xl font-semibold tracking-tight md:text-6xl">
              {first || "—"} {second && <><span className="text-white/50">&</span> {second}</>}
            </h1>
            <div className="mt-4 flex flex-wrap items-center gap-4 text-sm text-white/60">
              {featured?.wedding_date && (
                <span className="inline-flex items-center gap-1.5"><Calendar className="h-4 w-4" />{new Date(featured.wedding_date).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}</span>
              )}
              <span className="inline-flex items-center gap-1.5"><MapPin className="h-4 w-4" />{cityLabel}</span>
              {featured?.budget_amount != null && (
                <span className="inline-flex items-center gap-1.5"><CreditCard className="h-4 w-4" />{inr(featured.budget_amount)} budget</span>
              )}
            </div>
          </div>
          <div className="text-right">
            <div className="text-[11px] uppercase tracking-widest text-white/40">Countdown</div>
            {cd ? (
              <div className="mt-2 flex items-start gap-3 tabular-nums">
                {[
                  { v: cd.days, l: "days" },
                  { v: cd.hours, l: "hrs" },
                  { v: cd.mins, l: "min" },
                  { v: cd.secs, l: "sec" },
                ].map((u) => (
                  <div key={u.l}>
                    <div className="text-4xl md:text-5xl font-semibold leading-none">{String(u.v).padStart(2, "0")}</div>
                    <div className="mt-1 text-[10px] uppercase tracking-widest text-white/40">{u.l}</div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="mt-1 text-sm text-white/50">No wedding date set</div>
            )}
          </div>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
        <div className="space-y-6">
          {/* Journey — from pipeline stages */}
          <div className="rounded-3xl border border-[var(--op-line-strong)] bg-white/[0.03] p-6 backdrop-blur-xl">
            <div className="mb-5 flex items-center justify-between">
              <h2 className="text-sm font-medium text-white/80">Journey</h2>
              <span className="text-xs text-white/40">{done} of {total} · {Math.round((done / total) * 100)}%</span>
            </div>
            {milestones.length ? (
              <div className="space-y-3">
                {milestones.map((m, i) => (
                  <motion.div
                    key={m.title}
                    initial={{ opacity: 0, x: -8 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ delay: i * 0.04 }}
                    className={`flex items-center gap-3 rounded-2xl border p-3 ${m.active ? "border-[var(--op-brand)]/40 bg-[var(--op-brand)]/8" : "border-white/5 bg-white/[0.02]"}`}
                  >
                    <span
                      className={`inline-flex h-6 w-6 items-center justify-center rounded-full ${m.done ? "bg-emerald-400 text-black" : m.active ? "text-white" : "border border-white/15 bg-[var(--op-bg)] text-white/40"}`}
                      style={m.active ? { background: m.color } : undefined}
                    >
                      {m.done ? <CheckCircle2 className="h-3.5 w-3.5" /> : <Clock className="h-3 w-3" />}
                    </span>
                    <div className={`flex-1 text-sm ${m.done ? "text-white/50" : ""}`}>{m.title}</div>
                    {m.active && <span className="text-[10px] uppercase tracking-widest text-white/50">Current</span>}
                  </motion.div>
                ))}
              </div>
            ) : (
              <div className="rounded-2xl border border-dashed border-white/10 p-6 text-center text-xs text-white/40">
                {featured ? "Assign this lead to a pipeline stage to see the journey." : "Add an upcoming wedding in CRM to activate the portal."}
              </div>
            )}
          </div>

          {/* Quick tiles */}
          <div className="grid gap-4 md:grid-cols-3">
            <div className="group relative overflow-hidden rounded-2xl border border-[var(--op-line-strong)] bg-white/[0.03] p-5 backdrop-blur-xl">
              <div className="absolute -right-10 -top-10 h-32 w-32 rounded-full bg-gradient-to-br from-rose-400 to-orange-300 opacity-20 blur-2xl" />
              <ImageIcon className="h-4 w-4 text-white/70" />
              <div className="mt-3 text-sm font-medium">Invitations</div>
              <div className="mt-1 text-xs text-white/50">{clientInvites.length} linked · {clientInvites.filter((i: any) => i.status === "published").length} published</div>
            </div>
            <div className="group relative overflow-hidden rounded-2xl border border-[var(--op-line-strong)] bg-white/[0.03] p-5 backdrop-blur-xl">
              <div className="absolute -right-10 -top-10 h-32 w-32 rounded-full bg-gradient-to-br from-violet-400 to-indigo-300 opacity-20 blur-2xl" />
              <FileText className="h-4 w-4 text-white/70" />
              <div className="mt-3 text-sm font-medium">Documents</div>
              <div className="mt-1 text-xs text-white/50">{clientInvoices.length} invoice{clientInvoices.length === 1 ? "" : "s"}</div>
            </div>
            <div className="group relative overflow-hidden rounded-2xl border border-[var(--op-line-strong)] bg-white/[0.03] p-5 backdrop-blur-xl">
              <div className="absolute -right-10 -top-10 h-32 w-32 rounded-full bg-gradient-to-br from-emerald-400 to-teal-300 opacity-20 blur-2xl" />
              <CreditCard className="h-4 w-4 text-white/70" />
              <div className="mt-3 text-sm font-medium">Payments</div>
              <div className="mt-1 text-xs text-white/50">{inr(paid)} paid · {inr(due)} due</div>
            </div>
          </div>

          {/* Invoices list */}
          <div className="rounded-3xl border border-[var(--op-line-strong)] bg-white/[0.03] p-6 backdrop-blur-xl">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-sm font-medium text-white/80">Invoices</h2>
              <span className="text-xs text-white/40">{clientInvoices.length} total</span>
            </div>
            {clientInvoices.length ? (
              <div className="divide-y divide-white/5">
                {clientInvoices.map((i) => (
                  <div key={i.id} className="flex items-center justify-between py-2.5 text-xs">
                    <div>
                      <div className="font-medium text-white/90">{i.number}</div>
                      <div className="text-white/40">{new Date(i.issued_at).toLocaleDateString()} · {i.status}</div>
                    </div>
                    <div className="text-right">
                      <div className="tabular-nums">{inr(Number(i.amount) + Number(i.tax_amount))}</div>
                      {i.due_date && <div className="text-white/40">Due {new Date(i.due_date).toLocaleDateString()}</div>}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="rounded-2xl border border-dashed border-white/10 p-6 text-center text-xs text-white/40">
                No invoices matched to this client yet — create one in Financials.
              </div>
            )}
          </div>
        </div>

        <div className="space-y-6">
          {/* Next payment */}
          <div className="rounded-3xl border border-[var(--op-line-strong)] bg-white/[0.03] p-5 backdrop-blur-xl">
            <h2 className="text-sm font-medium">Next payment</h2>
            {nextDue ? (
              <>
                <div className="mt-3 text-3xl font-semibold">{inr(Number(nextDue.amount) + Number(nextDue.tax_amount))}</div>
                <div className="mt-1 text-xs text-white/50">
                  {nextDue.due_date ? `Due ${new Date(nextDue.due_date).toLocaleDateString()}` : "No due date"} · {nextDue.number}
                </div>
                <button className="mt-4 w-full rounded-xl bg-white py-2 text-xs font-medium text-black">Share payment link</button>
                <button className="mt-2 inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-[var(--op-line-strong)] py-2 text-xs text-white/70">
                  <Download className="h-3.5 w-3.5" />Invoice PDF
                </button>
              </>
            ) : (
              <div className="mt-4 rounded-2xl border border-dashed border-white/10 p-5 text-center text-xs text-white/40">
                All caught up — nothing due.
              </div>
            )}
          </div>

          {/* Linked invites */}
          <div className="rounded-3xl border border-[var(--op-line-strong)] bg-white/[0.03] p-5 backdrop-blur-xl">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="inline-flex items-center gap-2 text-sm font-medium"><Users className="h-4 w-4" />Invitations</h2>
              <span className="text-[10px] text-white/40">{clientInvites.length}</span>
            </div>
            {clientInvites.length ? (
              <div className="space-y-2">
                {clientInvites.slice(0, 6).map((i: any) => (
                  <div key={i.id} className="flex items-center justify-between rounded-xl border border-white/5 bg-white/[0.02] p-2.5 text-xs">
                    <div className="truncate">
                      <div className="truncate font-medium text-white/90">{i.couple_name || "Untitled invite"}</div>
                      <div className="text-white/40">/{i.slug}</div>
                    </div>
                    <span className={`rounded-full px-2 py-0.5 text-[10px] ${i.status === "published" ? "bg-emerald-400/20 text-emerald-300" : "bg-white/10 text-white/60"}`}>{i.status}</span>
                  </div>
                ))}
              </div>
            ) : (
              <div className="text-xs text-white/40">No invites linked yet.</div>
            )}
          </div>
        </div>
      </div>
    </Layout>
  );
}
