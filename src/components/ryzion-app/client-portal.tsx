import { useEffect, useMemo, useState } from "react";
import { motion, AnimatePresence } from "motion/react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useNavigate } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import {
  Heart,
  CheckCircle2,
  Clock,
  FileText,
  Image as ImageIcon,
  CreditCard,
  Users,
  MapPin,
  Calendar,
  Download,
  ChevronDown,
  LogOut,
  Loader2,
  Sparkles,
  Trash2,
  Plus,
  Copy,
  Search,
  Check,
  Key,
  ShieldAlert,
} from "lucide-react";
import { getUpcomingWeddings, getCrmBoard } from "@/lib/crm.functions";
import { getFinanceOverview } from "@/lib/finance.functions";
import { listInvites } from "@/lib/invites.functions";
import { Layout } from "@/components/ryzion-app/shell";
import { toast } from "sonner";
import { listClients, createClientUser, deleteClient } from "@/lib/auth.functions";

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
  const navigate = useNavigate();
  const [authChecked, setAuthChecked] = useState(false);
  const [sessionUser, setSessionUser] = useState<any>(null);

  // Authenticated state check
  useEffect(() => {
    supabase.auth.getSession().then(async ({ data: { session } }) => {
      if (!session) {
        navigate({ to: "/login" });
        return;
      }
      const { data: profile } = await supabase
        .from("profiles")
        .select("*")
        .eq("id", session.user.id)
        .single();
      const { data: roles } = await supabase
        .from("user_roles")
        .select("role")
        .eq("user_id", session.user.id);

      setSessionUser({
        ...session.user,
        fullName: profile?.full_name || session.user.email,
        role: roles?.[0]?.role || "client",
      });
      setAuthChecked(true);
    });
  }, [navigate]);

  if (!authChecked) {
    return (
      <div className="min-h-screen grid place-items-center bg-[#0a0a0b] text-white/40 text-sm">
        <Loader2 className="h-6 w-6 animate-spin opacity-50" />
      </div>
    );
  }

  if (sessionUser?.role !== "client") {
    return (
      <Layout activePath="/app/client-portal" breadcrumb={["Clients", "Client Portal"]}>
        <ClientPortalAdminView />
      </Layout>
    );
  }

  return <ClientPortalView sessionUser={sessionUser} />;
}

function ClientPortalView({ sessionUser }: { sessionUser: any }) {
  const navigate = useNavigate();
  const authChecked = true;
  const upcomingFn = useServerFn(getUpcomingWeddings);
  const boardFn = useServerFn(getCrmBoard);
  const financeFn = useServerFn(getFinanceOverview);
  const invitesFn = useServerFn(listInvites);

  const { data: upcoming } = useQuery({
    queryKey: ["client-upcoming"],
    queryFn: () => upcomingFn(),
    enabled: authChecked,
  });
  const { data: board } = useQuery({
    queryKey: ["client-board"],
    queryFn: () => boardFn(),
    enabled: authChecked,
  });
  const { data: finance } = useQuery({
    queryKey: ["client-finance"],
    queryFn: () => financeFn({ data: {} } as any),
    enabled: authChecked,
  });
  const { data: invites } = useQuery({
    queryKey: ["client-invites"],
    queryFn: () => invitesFn(),
    enabled: authChecked,
  });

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
    return finance.invoices.filter((i) =>
      i.client_name.toLowerCase().includes(name.split(/[×&]/)[0].trim()),
    );
  }, [finance, featured]);

  const paid = clientInvoices
    .filter((i) => i.status === "paid")
    .reduce((a, i) => a + Number(i.amount) + Number(i.tax_amount), 0);
  const due = clientInvoices
    .filter((i) => i.status !== "paid" && i.status !== "void")
    .reduce((a, i) => a + Number(i.amount) + Number(i.tax_amount), 0);
  const nextDue = clientInvoices
    .filter((i) => i.status === "sent" || i.status === "overdue")
    .sort((a, b) => new Date(a.due_date ?? 0).getTime() - new Date(b.due_date ?? 0).getTime())[0];

  const clientInvites = useMemo(() => {
    if (!invites || !featured) return [];
    const key = featured.couple_name.toLowerCase().split(/[×&]/)[0].trim();
    return invites.filter((i: any) => (i.couple_name ?? "").toLowerCase().includes(key));
  }, [invites, featured]);

  const coupleName = featured?.couple_name ?? "Client Portal";
  const [first, second] = coupleName.split(/\s*[×&]\s*/);
  const cityLabel = featured?.city ?? "—";
  const done = milestones.filter((m) => m.done).length;
  const total = milestones.length || 1;

  async function handleSignOut() {
    await supabase.auth.signOut();
    navigate({ to: "/login" });
  }

  if (!authChecked) {
    return (
      <div className="min-h-screen grid place-items-center bg-[#0a0a0b] text-white/40 text-sm">
        <Loader2 className="h-6 w-6 animate-spin opacity-50" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#0a0a0b] text-white/90 antialiased selection:bg-[#5B7FFF]/30">
      {/* Background decoration */}
      <div className="pointer-events-none fixed inset-0 opacity-40">
        <div className="absolute -top-40 left-1/3 h-[600px] w-[600px] rounded-full bg-[radial-gradient(closest-side,rgba(91,127,255,0.22),transparent)]" />
        <div className="absolute bottom-0 right-0 h-[500px] w-[500px] rounded-full bg-[radial-gradient(closest-side,rgba(168,85,247,0.18),transparent)]" />
      </div>

      {/* Header Navigation */}
      <header className="sticky top-0 z-30 border-b border-white/10 bg-[#0a0a0b]/70 backdrop-blur-xl px-6 py-4 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-white text-[13px] font-semibold text-black">
            R
          </span>
          <span className="font-semibold tracking-tight">Ryzion Client Workspace</span>
        </div>
        <div className="flex items-center gap-4 text-sm">
          <span className="text-white/40">
            Logged in as <strong className="text-white/80">{sessionUser.fullName}</strong>
          </span>
          <button
            onClick={handleSignOut}
            className="flex items-center gap-1.5 rounded-lg border border-white/10 px-3 py-1.5 hover:bg-white/5 transition"
          >
            <LogOut className="h-4 w-4" /> Sign out
          </button>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-6 py-8">
        {/* Wedding selector */}
        {(upcoming?.length ?? 0) > 0 && (
          <div className="mb-6 flex items-center gap-2">
            <label className="text-xs uppercase tracking-widest text-white/40">Viewing Event</label>
            <div className="relative">
              <select
                value={featured?.id ?? ""}
                onChange={(e) => setSelectedId(e.target.value)}
                className="appearance-none rounded-lg border border-white/10 bg-white/[0.03] px-3 py-1.5 pr-8 text-xs text-white outline-none focus:border-[#5B7FFF]/50"
              >
                {upcoming?.map((u) => (
                  <option key={u.id} value={u.id} className="bg-[#141416]">
                    {u.couple_name} ·{" "}
                    {new Date(u.wedding_date!).toLocaleDateString(undefined, {
                      month: "short",
                      day: "numeric",
                      year: "numeric",
                    })}
                  </option>
                ))}
              </select>
              <ChevronDown className="pointer-events-none absolute right-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-white/40" />
            </div>
          </div>
        )}

        <div className="mb-8 overflow-hidden rounded-3xl border border-white/10 bg-gradient-to-br from-[#5B7FFF]/15 via-purple-500/10 to-rose-400/10 p-8 backdrop-blur-xl">
          <div className="flex flex-wrap items-end justify-between gap-6">
            <div>
              <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3 py-1 text-[11px] backdrop-blur">
                <Heart className="h-3 w-3 fill-rose-400 text-rose-400" /> Secure Client Portal
              </div>
              <h1 className="text-5xl font-semibold tracking-tight md:text-6xl">
                {first || "—"}{" "}
                {second && (
                  <>
                    <span className="text-white/50">&</span> {second}
                  </>
                )}
              </h1>
              <div className="mt-4 flex flex-wrap items-center gap-4 text-sm text-white/60">
                {featured?.wedding_date && (
                  <span className="inline-flex items-center gap-1.5">
                    <Calendar className="h-4 w-4" />
                    {new Date(featured.wedding_date).toLocaleDateString(undefined, {
                      month: "short",
                      day: "numeric",
                      year: "numeric",
                    })}
                  </span>
                )}
                <span className="inline-flex items-center gap-1.5">
                  <MapPin className="h-4 w-4" />
                  {cityLabel}
                </span>
                {featured?.budget_amount != null && (
                  <span className="inline-flex items-center gap-1.5">
                    <CreditCard className="h-4 w-4" />
                    {inr(featured.budget_amount)} budget
                  </span>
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
                      <div className="text-4xl md:text-5xl font-semibold leading-none">
                        {String(u.v).padStart(2, "0")}
                      </div>
                      <div className="mt-1 text-[10px] uppercase tracking-widest text-white/40">
                        {u.l}
                      </div>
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
            <div className="rounded-3xl border border-white/10 bg-white/[0.03] p-6 backdrop-blur-xl">
              <div className="mb-5 flex items-center justify-between">
                <h2 className="text-sm font-medium text-white/80">Journey Milestone Checklist</h2>
                <span className="text-xs text-white/40">
                  {done} of {total} · {Math.round((done / total) * 100)}%
                </span>
              </div>
              {milestones.length ? (
                <div className="space-y-3">
                  {milestones.map((m, i) => (
                    <motion.div
                      key={m.title}
                      initial={{ opacity: 0, x: -8 }}
                      animate={{ opacity: 1, x: 0 }}
                      transition={{ delay: i * 0.04 }}
                      className={`flex items-center gap-3 rounded-2xl border p-3 ${m.active ? "border-[#5B7FFF]/40 bg-[#5B7FFF]/10" : "border-white/5 bg-white/[0.02]"}`}
                    >
                      <span
                        className={`inline-flex h-6 w-6 items-center justify-center rounded-full ${m.done ? "bg-emerald-400 text-black" : m.active ? "text-white" : "border border-white/15 bg-black text-white/40"}`}
                        style={m.active ? { background: m.color } : undefined}
                      >
                        {m.done ? (
                          <CheckCircle2 className="h-3.5 w-3.5" />
                        ) : (
                          <Clock className="h-3 w-3" />
                        )}
                      </span>
                      <div className={`flex-1 text-sm ${m.done ? "text-white/50" : ""}`}>
                        {m.title}
                      </div>
                      {m.active && (
                        <span className="text-[10px] uppercase tracking-widest text-white/50">
                          Current
                        </span>
                      )}
                    </motion.div>
                  ))}
                </div>
              ) : (
                <div className="rounded-2xl border border-dashed border-white/10 p-6 text-center text-xs text-white/40">
                  {featured
                    ? "Assign this lead to a pipeline stage to see the journey."
                    : "Add an upcoming wedding in CRM to activate the portal."}
                </div>
              )}
            </div>

            {/* Quick tiles */}
            <div className="grid gap-4 md:grid-cols-3">
              <div className="group relative overflow-hidden rounded-2xl border border-white/10 bg-white/[0.03] p-5 backdrop-blur-xl">
                <div className="absolute -right-10 -top-10 h-32 w-32 rounded-full bg-gradient-to-br from-rose-400 to-orange-300 opacity-20 blur-2xl" />
                <ImageIcon className="h-4 w-4 text-white/70" />
                <div className="mt-3 text-sm font-medium">Invitations</div>
                <div className="mt-1 text-xs text-white/50">
                  {clientInvites.length} linked ·{" "}
                  {clientInvites.filter((i: any) => i.status === "published").length} published
                </div>
              </div>
              <div className="group relative overflow-hidden rounded-2xl border border-white/10 bg-white/[0.03] p-5 backdrop-blur-xl">
                <div className="absolute -right-10 -top-10 h-32 w-32 rounded-full bg-gradient-to-br from-violet-400 to-indigo-300 opacity-20 blur-2xl" />
                <FileText className="h-4 w-4 text-white/70" />
                <div className="mt-3 text-sm font-medium">Documents</div>
                <div className="mt-1 text-xs text-white/50">
                  {clientInvoices.length} invoice{clientInvoices.length === 1 ? "" : "s"}
                </div>
              </div>
              <div className="group relative overflow-hidden rounded-2xl border border-white/10 bg-white/[0.03] p-5 backdrop-blur-xl">
                <div className="absolute -right-10 -top-10 h-32 w-32 rounded-full bg-gradient-to-br from-emerald-400 to-teal-300 opacity-20 blur-2xl" />
                <CreditCard className="h-4 w-4 text-white/70" />
                <div className="mt-3 text-sm font-medium">Payments</div>
                <div className="mt-1 text-xs text-white/50">
                  {inr(paid)} paid · {inr(due)} due
                </div>
              </div>
            </div>

            {/* Invoices list */}
            <div className="rounded-3xl border border-white/10 bg-white/[0.03] p-6 backdrop-blur-xl">
              <div className="mb-4 flex items-center justify-between">
                <h2 className="text-sm font-medium text-white/80">Invoices & Bills</h2>
                <span className="text-xs text-white/40">{clientInvoices.length} total</span>
              </div>
              {clientInvoices.length ? (
                <div className="divide-y divide-white/5">
                  {clientInvoices.map((i) => (
                    <div key={i.id} className="flex items-center justify-between py-2.5 text-xs">
                      <div>
                        <div className="font-medium text-white/90">{i.number}</div>
                        <div className="text-white/40">
                          {new Date(i.issued_at).toLocaleDateString()} · {i.status}
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="tabular-nums">
                          {inr(Number(i.amount) + Number(i.tax_amount))}
                        </div>
                        {i.due_date && (
                          <div className="text-white/40">
                            Due {new Date(i.due_date).toLocaleDateString()}
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="rounded-2xl border border-dashed border-white/10 p-6 text-center text-xs text-white/40">
                  No invoices matched to this client yet.
                </div>
              )}
            </div>
          </div>

          <div className="space-y-6">
            {/* Next payment */}
            <div className="rounded-3xl border border-white/10 bg-white/[0.03] p-5 backdrop-blur-xl">
              <h2 className="text-sm font-medium">Next payment</h2>
              {nextDue ? (
                <>
                  <div className="mt-3 text-3xl font-semibold">
                    {inr(Number(nextDue.amount) + Number(nextDue.tax_amount))}
                  </div>
                  <div className="mt-1 text-xs text-white/50">
                    {nextDue.due_date
                      ? `Due ${new Date(nextDue.due_date).toLocaleDateString()}`
                      : "No due date"}{" "}
                    · {nextDue.number}
                  </div>
                  <button className="mt-4 w-full rounded-xl bg-white py-2 text-xs font-medium text-black">
                    Pay Now
                  </button>
                  <button className="mt-2 inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-white/10 py-2 text-xs text-white/70">
                    <Download className="h-3.5 w-3.5" />
                    Invoice PDF
                  </button>
                </>
              ) : (
                <div className="mt-4 rounded-2xl border border-dashed border-white/10 p-5 text-center text-xs text-white/40">
                  All caught up — nothing due.
                </div>
              )}
            </div>

            {/* Linked invites */}
            <div className="rounded-3xl border border-white/10 bg-white/[0.03] p-5 backdrop-blur-xl">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="inline-flex items-center gap-2 text-sm font-medium">
                  <Users className="h-4 w-4" />
                  Wedding Invitations
                </h2>
                <span className="text-[10px] text-white/40">{clientInvites.length}</span>
              </div>
              {clientInvites.length ? (
                <div className="space-y-2">
                  {clientInvites.slice(0, 6).map((i: any) => (
                    <div
                      key={i.id}
                      className="flex items-center justify-between rounded-xl border border-white/5 bg-white/[0.02] p-2.5 text-xs"
                    >
                      <div className="truncate">
                        <div className="truncate font-medium text-white/90">
                          {i.couple_name || "Untitled invite"}
                        </div>
                        <div className="text-white/40">/{i.slug}</div>
                      </div>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] ${i.status === "published" ? "bg-emerald-400/20 text-emerald-300" : "bg-white/10 text-white/60"}`}
                      >
                        {i.status}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="text-xs text-white/40">No invites linked yet.</div>
              )}
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}

function ClientPortalAdminView() {
  const listFn = useServerFn(listClients);
  const createFn = useServerFn(createClientUser);
  const deleteFn = useServerFn(deleteClient);

  const { data: clients, refetch, isLoading } = useQuery({
    queryKey: ["admin-clients"],
    queryFn: () => listFn(),
  });

  const [email, setEmail] = useState("");
  const [fullName, setFullName] = useState("");
  const [password, setPassword] = useState("");
  const [createdUser, setCreatedUser] = useState<any>(null);
  const [search, setSearch] = useState("");

  const createMutation = useMutation({
    mutationFn: (v: { email: string; fullName: string; password?: string }) => createFn(v),
    onSuccess: (res) => {
      refetch();
      setEmail("");
      setFullName("");
      setPassword("");
      setCreatedUser(res);
      toast.success("Client portal login created!");
    },
    onError: (err: any) => {
      toast.error("Could not create login", { description: err?.message ?? String(err) });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteFn({ id }),
    onSuccess: () => {
      refetch();
      toast.success("Client account removed successfully.");
    },
    onError: (err: any) => {
      toast.error("Could not delete account", { description: err?.message ?? String(err) });
    },
  });

  const filtered = useMemo(() => {
    if (!clients) return [];
    const q = search.toLowerCase();
    return clients.filter(
      (c) =>
        c.fullName.toLowerCase().includes(q) ||
        c.email.toLowerCase().includes(q)
    );
  }, [clients, search]);

  const [copiedId, setCopiedId] = useState<string | null>(null);

  function handleCopy(text: string, id: string) {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    toast.success("Credentials copied!");
    setTimeout(() => setCopiedId(null), 2000);
  }

  return (
    <div className="space-y-6">
      {/* Overview Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="rounded-3xl border border-white/10 bg-white/[0.02] p-6 backdrop-blur-xl">
          <div className="text-[11px] uppercase tracking-widest text-white/40">Total Portals</div>
          <div className="mt-2 text-4xl font-semibold text-white/90">
            {clients?.length ?? 0}
          </div>
          <p className="mt-1 text-xs text-white/40">Active bride & groom logins</p>
        </div>
        <div className="rounded-3xl border border-white/10 bg-white/[0.02] p-6 backdrop-blur-xl md:col-span-2 flex items-center justify-between">
          <div>
            <div className="text-[11px] uppercase tracking-widest text-white/40">Client Portal Status</div>
            <div className="mt-2 text-lg font-medium text-emerald-400">
              Interactive Web App Ready
            </div>
            <p className="mt-1 text-xs text-white/40">
              Clients log in using their email at /login and see their custom checklist, countdown, & bills.
            </p>
          </div>
          <Heart className="h-10 w-10 text-rose-500/30" />
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Main list */}
        <div className="lg:col-span-2 rounded-3xl border border-white/10 bg-white/[0.02] p-6 backdrop-blur-xl">
          <div className="flex items-center justify-between gap-4 flex-wrap mb-6">
            <h2 className="text-lg font-semibold text-white/90">Active Clients</h2>
            <div className="relative w-full sm:w-64">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-white/40" />
              <input
                type="text"
                placeholder="Search clients..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full h-9 rounded-xl bg-white/[0.03] border border-white/10 pl-9 pr-3 text-xs text-white placeholder-white/30 focus:outline-none focus:border-white/20"
              />
            </div>
          </div>

          {isLoading ? (
            <div className="py-12 flex justify-center text-white/40 text-sm">
              <Loader2 className="h-6 w-6 animate-spin opacity-50" />
            </div>
          ) : filtered.length ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs text-white/80">
                <thead>
                  <tr className="border-b border-white/10 text-white/40 font-medium uppercase tracking-wider text-[10px]">
                    <th className="pb-3 font-medium">Client Info</th>
                    <th className="pb-3 font-medium">Email</th>
                    <th className="pb-3 font-medium">Created At</th>
                    <th className="pb-3 text-right font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {filtered.map((c) => (
                    <tr key={c.id} className="group">
                      <td className="py-4 pr-3 font-medium text-white/95">{c.fullName}</td>
                      <td className="py-4 pr-3 text-white/60">{c.email}</td>
                      <td className="py-4 pr-3 text-white/40">
                        {c.createdAt ? new Date(c.createdAt).toLocaleDateString() : "—"}
                      </td>
                      <td className="py-4 text-right">
                        <button
                          onClick={() => {
                            if (confirm(`Are you sure you want to delete ${c.fullName}'s login?`)) {
                              deleteMutation.mutate(c.id);
                            }
                          }}
                          className="h-8 w-8 inline-flex items-center justify-center rounded-lg border border-white/10 text-rose-400 hover:bg-rose-500/10 hover:border-rose-500/20 transition"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="py-12 text-center text-white/40">
              <Users className="h-8 w-8 mx-auto mb-2 opacity-30" />
              No client accounts found.
            </div>
          )}
        </div>

        {/* Create Form */}
        <div className="space-y-6">
          <div className="rounded-3xl border border-white/10 bg-white/[0.02] p-6 backdrop-blur-xl">
            <h2 className="text-base font-semibold text-white/95 mb-1 flex items-center gap-1.5">
              <Key className="h-4 w-4 text-[var(--op-brand)]" />
              Create Client Login
            </h2>
            <p className="text-xs text-white/40 mb-6">
              Generate credentials so brides or grooms can log in to view their checklist and invoice tracker.
            </p>

            <div className="space-y-4">
              <div>
                <label className="block text-[11px] font-medium text-white/40 uppercase mb-1">
                  Full Name
                </label>
                <input
                  type="text"
                  placeholder="e.g. Priyan & Sneha"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full h-10 rounded-xl bg-white/[0.03] border border-white/10 px-3 text-xs text-white placeholder-white/30 focus:outline-none focus:border-white/20"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-white/40 uppercase mb-1">
                  Email Address
                </label>
                <input
                  type="email"
                  placeholder="client@gmail.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full h-10 rounded-xl bg-white/[0.03] border border-white/10 px-3 text-xs text-white placeholder-white/30 focus:outline-none focus:border-white/20"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-white/40 uppercase mb-1">
                  Password <span className="text-[10px] text-white/30">(optional)</span>
                </label>
                <input
                  type="text"
                  placeholder="Leave empty to auto-generate"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full h-10 rounded-xl bg-white/[0.03] border border-white/10 px-3 text-xs text-white placeholder-white/30 focus:outline-none focus:border-white/20"
                />
              </div>

              <button
                disabled={!email || !fullName || createMutation.isPending}
                onClick={() =>
                  createMutation.mutate({
                    email,
                    fullName,
                    password: password || undefined,
                  })
                }
                className="w-full mt-2 h-10 rounded-xl bg-white text-black font-semibold text-xs hover:bg-white/90 transition disabled:opacity-40"
              >
                {createMutation.isPending ? "Creating Login..." : "Create Client Account"}
              </button>
            </div>
          </div>

          <AnimatePresence>
            {createdUser && (
              <motion.div
                initial={{ opacity: 0, y: 15 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 15 }}
                className="rounded-3xl border border-emerald-500/20 bg-emerald-500/5 p-6 backdrop-blur-xl relative"
              >
                <button
                  onClick={() => setCreatedUser(null)}
                  className="absolute top-4 right-4 text-white/40 hover:text-white/70 text-xs"
                >
                  Clear
                </button>
                <h3 className="text-sm font-semibold text-emerald-400 mb-3 flex items-center gap-1.5">
                  <Check className="h-4 w-4" />
                  Account Credentials Created!
                </h3>
                <p className="text-[11px] text-white/50 mb-4 leading-relaxed">
                  Provide these credentials to your client so they can log in to their portal:
                </p>
                <div className="space-y-2 rounded-xl bg-black/40 border border-white/5 p-3 text-[11.5px] font-mono select-all">
                  <div>
                    <span className="text-white/40">Email:</span> {createdUser.email}
                  </div>
                  {createdUser.tempPassword && (
                    <div>
                      <span className="text-white/40">Password:</span> {createdUser.tempPassword}
                    </div>
                  )}
                </div>

                <button
                  onClick={() => {
                    const text = `Hey ${createdUser.fullName},\n\nHere is the login to your Wedding Client Portal:\nURL: ${window.location.origin}/login\nEmail: ${createdUser.email}${createdUser.tempPassword ? `\nPassword: ${createdUser.tempPassword}` : ""}\n\nYou can track milestones, count down to the big day, and manage invoices securely.`;
                    handleCopy(text, createdUser.id);
                  }}
                  className="mt-4 w-full h-8 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-black font-semibold text-[11px] flex items-center justify-center gap-1.5 transition"
                >
                  <Copy className="h-3 w-3" />
                  Copy Invitation Text
                </button>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
    </div>
  );
}
