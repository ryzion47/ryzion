import { useEffect, useMemo, useState, type ReactNode } from "react";
import { motion } from "motion/react";
import { Layout } from "./shell";
import { supabase } from "@/integrations/supabase/client";
import { useServerFn } from "@tanstack/react-start";
import {
  adminListUsers,
  adminCreateUser,
  adminInviteUser,
  adminSuspendUser,
  adminUnsuspendUser,
  adminResetPassword,
  adminSetRole,
  adminSoftDeleteUser,
  adminRestoreUser,
  adminForceLogout,
  seedDevSuperAdmin,
} from "@/lib/admin-users.functions";
import { adminListSecurityEvents, type SecurityEventRow } from "@/lib/security-events.functions";
import { getSystemHealth, type SystemHealth } from "@/lib/system-health.functions";
import { toast } from "sonner";
import {
  Shield,
  Users,
  Building2,
  TrendingUp,
  Search,
  Activity,
  LayoutGrid,
  CreditCard,
  Ticket,
  Palette,
  Globe,
  HardDrive,
  LifeBuoy,
  Plus,
  Trash2,
  Pencil,
  Check,
  X,
  RefreshCw,
  Download,
  AlertTriangle,
  CheckCircle2,
  UserPlus,
  Mail,
  KeyRound,
  Ban,
  LogOut,
  RotateCcw,
  MoreHorizontal,
  Sparkles,
} from "lucide-react";

/* ────────────────────────────────────────────────────────────── types */
type Studio = {
  id: string;
  name: string;
  owner_email: string | null;
  plan: string;
  status: string;
  mrr: number;
  storage_gb: number;
  users_count: number;
  health: number;
  created_at: string;
};
type Subscription = {
  id: string;
  studio_id: string | null;
  plan: string;
  status: string;
  amount: number;
  renews_at: string | null;
};
type Coupon = {
  id: string;
  code: string;
  percent_off: number;
  active: boolean;
  expires_at: string | null;
  redemptions: number;
};
type Template = {
  id: string;
  name: string;
  category: string;
  published: boolean;
  uses: number;
  preview_url: string | null;
};
type Domain = {
  id: string;
  studio_id: string | null;
  domain: string;
  verified: boolean;
  ssl: boolean;
};
type Ticket = {
  id: string;
  studio_id: string | null;
  requester_email: string | null;
  subject: string;
  priority: string;
  status: string;
  created_at: string;
};
type ProfileRow = {
  id: string;
  email: string;
  full_name: string | null;
  studio: string | null;
  created_at: string;
};

/* ────────────────────────────────────────────────────────────── ui atoms */
const inr = (n: number) =>
  "₹" + (n >= 100000 ? (n / 100000).toFixed(2) + "L" : n.toLocaleString("en-IN"));

function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <div
      className={`rounded-3xl border border-[var(--op-line-strong)] bg-white/[0.03] backdrop-blur-xl ${className}`}
    >
      {children}
    </div>
  );
}
function Btn({
  children,
  onClick,
  variant = "ghost",
  className = "",
  title,
}: {
  children: ReactNode;
  onClick?: () => void;
  variant?: "ghost" | "primary" | "danger";
  className?: string;
  title?: string;
}) {
  const v =
    variant === "primary"
      ? "border-[var(--op-brand)]/50 bg-[var(--op-brand)]/20 text-white hover:bg-[var(--op-brand)]/30"
      : variant === "danger"
        ? "border-rose-400/40 bg-rose-400/10 text-rose-200 hover:bg-rose-400/20"
        : "border-[var(--op-line-strong)] bg-white/5 text-white/70 hover:border-white/20 hover:text-white";
  return (
    <button
      onClick={onClick}
      title={title}
      className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs transition ${v} ${className}`}
    >
      {children}
    </button>
  );
}
function Pill({
  tone,
  children,
}: {
  tone: "green" | "amber" | "rose" | "blue" | "gray";
  children: ReactNode;
}) {
  const t = {
    green: "border-emerald-400/30 bg-emerald-400/10 text-emerald-200",
    amber: "border-amber-400/30 bg-amber-400/10 text-amber-200",
    rose: "border-rose-400/30 bg-rose-400/10 text-rose-200",
    blue: "border-[var(--op-brand)]/30 bg-[var(--op-brand)]/10 text-[#a8bcff]",
    gray: "border-[var(--op-line-strong)] bg-white/5 text-white/60",
  }[tone];
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] ${t}`}
    >
      {children}
    </span>
  );
}
function Input(props: React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      {...props}
      className={`w-full rounded-lg border border-[var(--op-line-strong)] bg-white/5 px-3 py-2 text-sm text-white placeholder:text-white/30 focus:border-[var(--op-brand)]/50 focus:outline-none ${props.className || ""}`}
    />
  );
}

/* ────────────────────────────────────────────────────────────── page */
const TABS = [
  { id: "overview", label: "Overview", icon: LayoutGrid },
  { id: "health", label: "System Health", icon: Activity },
  { id: "studios", label: "Studios", icon: Building2 },
  { id: "users", label: "Users", icon: Users },
  { id: "security", label: "Security", icon: Shield },
  { id: "subs", label: "Subscriptions", icon: CreditCard },
  { id: "templates", label: "Templates", icon: Palette },
  { id: "domains", label: "Domains", icon: Globe },
  { id: "storage", label: "Storage", icon: HardDrive },
  { id: "coupons", label: "Coupons", icon: Ticket },
  { id: "support", label: "Support", icon: LifeBuoy },
] as const;
type TabId = (typeof TABS)[number]["id"];

export function AdminPanel() {
  const [tab, setTab] = useState<TabId>("overview");
  const [query, setQuery] = useState("");
  return (
    <Layout activePath="/app/admin" breadcrumb={["Platform", "Admin"]}>
      <div className="mb-6 flex flex-wrap items-center gap-3">
        <span className="inline-flex items-center gap-1.5 rounded-full border border-rose-400/30 bg-rose-400/10 px-3 py-1 text-[11px] text-rose-200">
          <Shield className="h-3 w-3" />
          Privileged mode · SUPER_ADMIN
        </span>
        <span className="text-xs text-white/40">All actions logged · RLS enforced</span>
      </div>
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-4xl font-semibold tracking-tight">Platform admin</h1>
          <p className="mt-2 text-sm text-white/50">
            Health, growth and revenue across all tenants.
          </p>
        </div>
        <label className="flex min-w-[280px] items-center gap-2 rounded-xl border border-[var(--op-line-strong)] bg-white/5 px-3 py-2 text-xs text-white/60">
          <Search className="h-3.5 w-3.5" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search studio, user, ticket…"
            className="w-full bg-transparent text-white placeholder:text-white/40 focus:outline-none"
          />
        </label>
      </div>

      {/* Tabs */}
      <div className="mb-6 flex flex-wrap gap-1 rounded-2xl border border-[var(--op-line-strong)] bg-white/[0.02] p-1">
        {TABS.map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs transition ${tab === t.id ? "bg-white/10 text-white" : "text-white/50 hover:text-white"}`}
          >
            <t.icon className="h-3.5 w-3.5" />
            {t.label}
          </button>
        ))}
      </div>

      {tab === "overview" && <Overview />}
      {tab === "studios" && <StudiosTab query={query} />}
      {tab === "users" && <UsersTab query={query} />}
      {tab === "security" && <SecurityTab />}
      {tab === "health" && <SystemHealthTab />}
      {tab === "subs" && <SubsTab />}
      {tab === "templates" && <TemplatesTab query={query} />}
      {tab === "domains" && <DomainsTab query={query} />}
      {tab === "storage" && <StorageTab />}
      {tab === "coupons" && <CouponsTab query={query} />}
      {tab === "support" && <SupportTab query={query} />}
    </Layout>
  );
}

/* ────────────────────────────────────────────────────────────── OVERVIEW */
function Overview() {
  const [s, setS] = useState<Studio[]>([]);
  const [t, setT] = useState<Ticket[]>([]);
  const [u, setU] = useState<number>(0);
  useEffect(() => {
    (async () => {
      const [{ data: st }, { data: tk }, { count }] = await Promise.all([
        supabase.from("studios").select("*").order("mrr", { ascending: false }),
        supabase
          .from("support_tickets")
          .select("*")
          .order("created_at", { ascending: false })
          .limit(6),
        supabase.from("profiles").select("*", { count: "exact", head: true }),
      ]);
      setS(st || []);
      setT(tk || []);
      setU(count || 0);
    })();
  }, []);
  const mrr = s.reduce((a, x) => a + Number(x.mrr || 0), 0);
  const active = s.filter((x) => x.status === "Active").length;
  const storage = s.reduce((a, x) => a + Number(x.storage_gb || 0), 0);
  const kpis = [
    {
      icon: Building2,
      label: "Studios",
      value: s.length.toString(),
      sub: `${active} active`,
      tint: "text-[var(--op-brand)]",
    },
    {
      icon: Users,
      label: "Users",
      value: u.toString(),
      sub: "across all tenants",
      tint: "text-emerald-300",
    },
    {
      icon: TrendingUp,
      label: "MRR",
      value: inr(mrr),
      sub: `ARR ${inr(mrr * 12)}`,
      tint: "text-amber-300",
    },
    {
      icon: HardDrive,
      label: "Storage",
      value: storage.toFixed(1) + " GB",
      sub: "R2 + Cloudinary",
      tint: "text-rose-300",
    },
  ];
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        {kpis.map((k, i) => (
          <motion.div
            key={k.label}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: i * 0.05 }}
          >
            <Card className="p-5">
              <div
                className={`inline-flex h-8 w-8 items-center justify-center rounded-lg bg-white/5 ${k.tint}`}
              >
                <k.icon className="h-4 w-4" />
              </div>
              <div className="mt-3 text-[11px] uppercase tracking-widest text-white/40">
                {k.label}
              </div>
              <div className="mt-1 text-2xl font-semibold">{k.value}</div>
              <div className="mt-1 text-[11px] text-white/50">{k.sub}</div>
            </Card>
          </motion.div>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-[1.6fr_1fr]">
        <Card>
          <div className="flex items-center justify-between border-b border-white/5 px-5 py-4">
            <h2 className="text-sm font-medium">Top studios by revenue</h2>
          </div>
          <div className="divide-y divide-white/5">
            {s.slice(0, 6).map((row) => (
              <div key={row.id} className="flex items-center justify-between gap-3 px-5 py-3">
                <div className="flex items-center gap-3">
                  <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-[var(--op-brand)] to-purple-500 text-[11px] font-semibold text-white">
                    {row.name.slice(0, 1)}
                  </span>
                  <div>
                    <div className="text-sm font-medium">{row.name}</div>
                    <div className="text-[11px] text-white/40">
                      {row.plan} · {row.users_count} users
                    </div>
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-sm">{inr(Number(row.mrr))}</div>
                  <div className="text-[11px] text-white/40">{row.storage_gb} GB</div>
                </div>
              </div>
            ))}
            {s.length === 0 && (
              <div className="p-6 text-center text-xs text-white/40">Loading studios…</div>
            )}
          </div>
        </Card>

        <Card className="p-5">
          <h2 className="mb-4 inline-flex items-center gap-2 text-sm font-medium">
            <Activity className="h-4 w-4" />
            Recent support
          </h2>
          <div className="space-y-3">
            {t.map((a) => (
              <div
                key={a.id}
                className="flex items-start gap-3 rounded-xl border border-white/5 bg-white/[0.02] p-3"
              >
                <span
                  className={`mt-1 h-2 w-2 flex-shrink-0 rounded-full ${a.priority === "urgent" ? "bg-rose-400" : a.priority === "high" ? "bg-amber-300" : "bg-emerald-400"}`}
                />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-xs text-white/80">{a.subject}</div>
                  <div className="mt-0.5 text-[10px] text-white/40">
                    {a.requester_email} · {a.status}
                  </div>
                </div>
              </div>
            ))}
            {t.length === 0 && <div className="text-xs text-white/40">No tickets yet.</div>}
          </div>
        </Card>
      </div>
    </div>
  );
}

/* ────────────────────────────────────────────────────────────── STUDIOS */
function StudiosTab({ query }: { query: string }) {
  const [rows, setRows] = useState<Studio[]>([]);
  const [loading, setLoading] = useState(true);
  const [showNew, setShowNew] = useState(false);
  const load = async () => {
    setLoading(true);
    const { data } = await supabase
      .from("studios")
      .select("*")
      .order("created_at", { ascending: false });
    setRows(data || []);
    setLoading(false);
  };
  useEffect(() => {
    load();
  }, []);
  const filtered = useMemo(
    () =>
      rows.filter(
        (r) =>
          !query ||
          r.name.toLowerCase().includes(query.toLowerCase()) ||
          r.owner_email?.toLowerCase().includes(query.toLowerCase()),
      ),
    [rows, query],
  );
  const del = async (id: string) => {
    if (!confirm("Delete this studio?")) return;
    await supabase.from("studios").delete().eq("id", id);
    load();
  };
  const cycleStatus = async (r: Studio) => {
    const next = r.status === "Active" ? "Trial" : r.status === "Trial" ? "Overdue" : "Active";
    await supabase.from("studios").update({ status: next }).eq("id", r.id);
    load();
  };
  const exportCsv = () => {
    const csv = [
      "name,plan,status,mrr,storage_gb,users,health",
      ...filtered.map(
        (r) =>
          `${r.name},${r.plan},${r.status},${r.mrr},${r.storage_gb},${r.users_count},${r.health}`,
      ),
    ].join("\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "studios.csv";
    a.click();
    URL.revokeObjectURL(url);
  };
  return (
    <Card>
      <div className="flex items-center justify-between gap-3 border-b border-white/5 px-5 py-4">
        <h2 className="text-sm font-medium">
          Studios <span className="ml-2 text-xs text-white/40">{filtered.length}</span>
        </h2>
        <div className="flex gap-2">
          <Btn onClick={load}>
            <RefreshCw className="h-3 w-3" />
            Refresh
          </Btn>
          <Btn onClick={exportCsv}>
            <Download className="h-3 w-3" />
            CSV
          </Btn>
          <Btn variant="primary" onClick={() => setShowNew(true)}>
            <Plus className="h-3 w-3" />
            New studio
          </Btn>
        </div>
      </div>
      {showNew && (
        <NewStudioRow
          onDone={() => {
            setShowNew(false);
            load();
          }}
          onCancel={() => setShowNew(false)}
        />
      )}
      <table className="w-full text-sm">
        <thead className="bg-white/[0.02] text-[11px] uppercase tracking-widest text-white/40">
          <tr>
            <th className="px-5 py-3 text-left font-medium">Studio</th>
            <th className="px-5 py-3 text-left font-medium">Plan</th>
            <th className="px-5 py-3 text-left font-medium">Users</th>
            <th className="px-5 py-3 text-left font-medium">MRR</th>
            <th className="px-5 py-3 text-left font-medium">Health</th>
            <th className="px-5 py-3 text-left font-medium">Status</th>
            <th className="px-5 py-3 text-right font-medium"></th>
          </tr>
        </thead>
        <tbody>
          {filtered.map((s, i) => (
            <motion.tr
              key={s.id}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: i * 0.02 }}
              className="border-t border-white/5 hover:bg-white/[0.03]"
            >
              <td className="px-5 py-3">
                <div className="flex items-center gap-2">
                  <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-gradient-to-br from-[var(--op-brand)] to-purple-500 text-[11px] font-semibold text-white">
                    {s.name.slice(0, 1)}
                  </span>
                  <div>
                    <div className="font-medium">{s.name}</div>
                    <div className="text-[10px] text-white/40">{s.owner_email}</div>
                  </div>
                </div>
              </td>
              <td className="px-5 py-3 text-white/60">{s.plan}</td>
              <td className="px-5 py-3 text-white/60">{s.users_count}</td>
              <td className="px-5 py-3 text-white/80">{inr(Number(s.mrr))}</td>
              <td className="px-5 py-3">
                <div className="flex items-center gap-2">
                  <div className="h-1.5 w-16 overflow-hidden rounded-full bg-white/5">
                    <div
                      className={`h-full ${s.health > 85 ? "bg-emerald-400" : s.health > 70 ? "bg-amber-300" : "bg-rose-400"}`}
                      style={{ width: `${s.health}%` }}
                    />
                  </div>
                  <span className="text-xs text-white/60">{s.health}</span>
                </div>
              </td>
              <td className="px-5 py-3">
                <button onClick={() => cycleStatus(s)}>
                  <Pill
                    tone={s.status === "Active" ? "green" : s.status === "Trial" ? "blue" : "rose"}
                  >
                    {s.status}
                  </Pill>
                </button>
              </td>
              <td className="px-5 py-3 text-right">
                <Btn variant="danger" onClick={() => del(s.id)}>
                  <Trash2 className="h-3 w-3" />
                </Btn>
              </td>
            </motion.tr>
          ))}
          {!loading && filtered.length === 0 && (
            <tr>
              <td colSpan={7} className="p-8 text-center text-xs text-white/40">
                No studios match.
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </Card>
  );
}
function NewStudioRow({ onDone, onCancel }: { onDone: () => void; onCancel: () => void }) {
  const [f, setF] = useState({ name: "", owner_email: "", plan: "Creator" });
  const save = async () => {
    if (!f.name) return;
    await supabase.from("studios").insert({
      name: f.name,
      owner_email: f.owner_email || null,
      plan: f.plan,
      mrr: f.plan === "Enterprise" ? 120000 : f.plan === "Pro" ? 28000 : 8400,
    });
    onDone();
  };
  return (
    <div className="grid gap-2 border-b border-white/5 bg-white/[0.02] p-4 md:grid-cols-[2fr_2fr_1fr_auto]">
      <Input
        placeholder="Studio name"
        value={f.name}
        onChange={(e) => setF({ ...f, name: e.target.value })}
      />
      <Input
        placeholder="owner@email.com"
        value={f.owner_email}
        onChange={(e) => setF({ ...f, owner_email: e.target.value })}
      />
      <select
        value={f.plan}
        onChange={(e) => setF({ ...f, plan: e.target.value })}
        className="rounded-lg border border-[var(--op-line-strong)] bg-white/5 px-3 py-2 text-sm text-white"
      >
        <option>Free</option>
        <option>Creator</option>
        <option>Pro</option>
        <option>Enterprise</option>
      </select>
      <div className="flex gap-2">
        <Btn variant="primary" onClick={save}>
          <Check className="h-3 w-3" />
          Create
        </Btn>
        <Btn onClick={onCancel}>
          <X className="h-3 w-3" />
        </Btn>
      </div>
    </div>
  );
}

/* ────────────────────────────────────────────────────────────── USERS */
type AdminUser = {
  id: string;
  email: string;
  full_name: string | null;
  studio: string | null;
  phone?: string | null;
  status?: string | null;
  deleted_at?: string | null;
  created_at: string;
  role?: string | null;
  banned_until?: string | null;
  last_sign_in_at?: string | null;
};

type AppRole = "superadmin" | "admin" | "staff" | "photographer" | "vendor" | "client";
const ROLES: AppRole[] = ["superadmin", "admin", "staff", "photographer", "vendor", "client"];

function UsersTab({ query }: { query: string }) {
  const listFn = useServerFn(adminListUsers);
  const createFn = useServerFn(adminCreateUser);
  const inviteFn = useServerFn(adminInviteUser);
  const suspendFn = useServerFn(adminSuspendUser);
  const unsuspendFn = useServerFn(adminUnsuspendUser);
  const resetPwFn = useServerFn(adminResetPassword);
  const setRoleFn = useServerFn(adminSetRole);
  const softDeleteFn = useServerFn(adminSoftDeleteUser);
  const restoreFn = useServerFn(adminRestoreUser);
  const forceLogoutFn = useServerFn(adminForceLogout);
  const seedFn = useServerFn(seedDevSuperAdmin);

  const [rows, setRows] = useState<AdminUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);
  const [showInvite, setShowInvite] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const data = (await listFn()) as AdminUser[];
      setRows(data ?? []);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const filtered = rows.filter(
    (r) =>
      !query ||
      r.email?.toLowerCase().includes(query.toLowerCase()) ||
      r.full_name?.toLowerCase().includes(query.toLowerCase()),
  );

  const runSeed = async () => {
    try {
      const res = (await seedFn()) as {
        ok: boolean;
        reason?: string;
        created?: boolean;
        email?: string;
      };
      if (!res.ok) toast.error(res.reason ?? "Seed failed");
      else toast.success(res.created ? `Created ${res.email}` : `Ensured ${res.email}`);
      load();
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  const changeRole = async (u: AdminUser, role: AppRole) => {
    try {
      await setRoleFn({ data: { userId: u.id, role } });
      toast.success(`Role → ${role}`);
      load();
    } catch (e) {
      toast.error((e as Error).message);
    }
  };
  const suspend = async (u: AdminUser) => {
    if (!confirm(`Suspend ${u.email}?`)) return;
    try {
      await suspendFn({ data: { userId: u.id } });
      toast.success("Suspended");
      load();
    } catch (e) {
      toast.error((e as Error).message);
    }
  };
  const unsuspend = async (u: AdminUser) => {
    try {
      await unsuspendFn({ data: { userId: u.id } });
      toast.success("Reactivated");
      load();
    } catch (e) {
      toast.error((e as Error).message);
    }
  };
  const reset = async (u: AdminUser) => {
    try {
      await resetPwFn({ data: { email: u.email } });
      toast.success("Recovery link sent");
    } catch (e) {
      toast.error((e as Error).message);
    }
  };
  const softDelete = async (u: AdminUser) => {
    if (!confirm(`Soft-delete ${u.email}? User will be banned & flagged deleted.`)) return;
    try {
      await softDeleteFn({ data: { userId: u.id } });
      toast.success("Deleted");
      load();
    } catch (e) {
      toast.error((e as Error).message);
    }
  };
  const restore = async (u: AdminUser) => {
    try {
      await restoreFn({ data: { userId: u.id } });
      toast.success("Restored");
      load();
    } catch (e) {
      toast.error((e as Error).message);
    }
  };
  const forceLogout = async (u: AdminUser) => {
    try {
      await forceLogoutFn({ data: { userId: u.id } });
      toast.success("Sessions revoked");
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  return (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/5 px-5 py-4">
        <h2 className="text-sm font-medium">
          Users <span className="ml-2 text-xs text-white/40">{filtered.length}</span>
        </h2>
        <div className="flex flex-wrap gap-2">
          <Btn onClick={load}>
            <RefreshCw className="h-3 w-3" />
            Refresh
          </Btn>
          <Btn onClick={runSeed}>
            <Sparkles className="h-3 w-3" />
            Seed DEV super admin
          </Btn>
          <Btn onClick={() => setShowInvite(true)}>
            <Mail className="h-3 w-3" />
            Invite
          </Btn>
          <Btn variant="primary" onClick={() => setShowCreate(true)}>
            <UserPlus className="h-3 w-3" />
            Create user
          </Btn>
        </div>
      </div>

      {showCreate && (
        <CreateUserForm
          onCancel={() => setShowCreate(false)}
          onSubmit={async (payload) => {
            try {
              await createFn({ data: payload });
              toast.success(`Created ${payload.email}`);
              setShowCreate(false);
              load();
            } catch (e) {
              toast.error((e as Error).message);
            }
          }}
        />
      )}
      {showInvite && (
        <InviteUserForm
          onCancel={() => setShowInvite(false)}
          onSubmit={async (email, role) => {
            try {
              await inviteFn({ data: { email, role } });
              toast.success(`Invite sent to ${email}`);
              setShowInvite(false);
              load();
            } catch (e) {
              toast.error((e as Error).message);
            }
          }}
        />
      )}

      <table className="w-full text-sm">
        <thead className="bg-white/[0.02] text-[11px] uppercase tracking-widest text-white/40">
          <tr>
            <th className="px-5 py-3 text-left font-medium">User</th>
            <th className="px-5 py-3 text-left font-medium">Email</th>
            <th className="px-5 py-3 text-left font-medium">Role</th>
            <th className="px-5 py-3 text-left font-medium">Status</th>
            <th className="px-5 py-3 text-left font-medium">Last sign-in</th>
            <th className="px-5 py-3 text-right font-medium">Actions</th>
          </tr>
        </thead>
        <tbody>
          {filtered.map((u) => {
            const isBanned = u.banned_until && new Date(u.banned_until).getTime() > Date.now();
            const isDeleted = u.status === "deleted";
            return (
              <tr key={u.id} className="border-t border-white/5 hover:bg-white/[0.03]">
                <td className="px-5 py-3">
                  <div className="flex items-center gap-2">
                    <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-gradient-to-br from-[var(--op-brand)] to-purple-500 text-[11px] font-semibold text-white">
                      {(u.full_name || u.email).slice(0, 1).toUpperCase()}
                    </span>
                    <span className="font-medium">{u.full_name || "—"}</span>
                  </div>
                </td>
                <td className="px-5 py-3 text-white/60">{u.email}</td>
                <td className="px-5 py-3">
                  <select
                    value={(u.role as AppRole) ?? "staff"}
                    onChange={(e) => changeRole(u, e.target.value as AppRole)}
                    className="rounded-md border border-[var(--op-line-strong)] bg-white/5 px-2 py-1 text-xs text-white"
                  >
                    {ROLES.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </td>
                <td className="px-5 py-3">
                  <Pill tone={isDeleted ? "rose" : isBanned ? "amber" : "green"}>
                    {isDeleted ? "deleted" : isBanned ? "suspended" : "active"}
                  </Pill>
                </td>
                <td className="px-5 py-3 text-[11px] text-white/40">
                  {u.last_sign_in_at ? new Date(u.last_sign_in_at).toLocaleString() : "—"}
                </td>
                <td className="px-5 py-3 text-right">
                  <div className="inline-flex flex-wrap justify-end gap-1">
                    <Btn onClick={() => reset(u)} title="Send password recovery">
                      <KeyRound className="h-3 w-3" />
                    </Btn>
                    <Btn onClick={() => forceLogout(u)} title="Force logout">
                      <LogOut className="h-3 w-3" />
                    </Btn>
                    {isDeleted ? (
                      <Btn onClick={() => restore(u)} title="Restore">
                        <RotateCcw className="h-3 w-3" />
                      </Btn>
                    ) : isBanned ? (
                      <Btn onClick={() => unsuspend(u)} title="Reactivate">
                        <CheckCircle2 className="h-3 w-3" />
                      </Btn>
                    ) : (
                      <Btn onClick={() => suspend(u)} title="Suspend">
                        <Ban className="h-3 w-3" />
                      </Btn>
                    )}
                    <Btn variant="danger" onClick={() => softDelete(u)} title="Soft delete">
                      <Trash2 className="h-3 w-3" />
                    </Btn>
                  </div>
                </td>
              </tr>
            );
          })}
          {!loading && filtered.length === 0 && (
            <tr>
              <td colSpan={6} className="p-8 text-center text-xs text-white/40">
                No users match.
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </Card>
  );
}

function CreateUserForm({
  onCancel,
  onSubmit,
}: {
  onCancel: () => void;
  onSubmit: (p: {
    email: string;
    password: string;
    first_name?: string;
    last_name?: string;
    phone?: string;
    role?: AppRole;
    studio?: string;
    language?: string;
    timezone?: string;
    notes?: string;
  }) => void;
}) {
  const [f, setF] = useState({
    first_name: "",
    last_name: "",
    email: "",
    phone: "",
    password: "",
    confirm: "",
    role: "staff" as AppRole,
    studio: "",
    language: "en",
    timezone: "Asia/Kolkata",
    notes: "",
  });
  const [showPw, setShowPw] = useState(false);
  const submit = () => {
    if (!f.email || !f.password) {
      toast.error("Email and password are required");
      return;
    }
    if (f.password.length < 8) {
      toast.error("Password must be ≥ 8 chars");
      return;
    }
    if (f.password !== f.confirm) {
      toast.error("Passwords don't match");
      return;
    }
    onSubmit({
      email: f.email.trim(),
      password: f.password,
      first_name: f.first_name || undefined,
      last_name: f.last_name || undefined,
      phone: f.phone || undefined,
      role: f.role,
      studio: f.studio || undefined,
      language: f.language,
      timezone: f.timezone,
      notes: f.notes || undefined,
    });
  };
  return (
    <div className="grid gap-3 border-b border-white/5 bg-white/[0.02] p-5 md:grid-cols-2">
      <Input
        placeholder="First name"
        value={f.first_name}
        onChange={(e) => setF({ ...f, first_name: e.target.value })}
      />
      <Input
        placeholder="Last name"
        value={f.last_name}
        onChange={(e) => setF({ ...f, last_name: e.target.value })}
      />
      <Input
        placeholder="Email *"
        value={f.email}
        onChange={(e) => setF({ ...f, email: e.target.value })}
      />
      <Input
        placeholder="Phone"
        value={f.phone}
        onChange={(e) => setF({ ...f, phone: e.target.value })}
      />
      <Input
        type={showPw ? "text" : "password"}
        placeholder="Password * (min 8)"
        value={f.password}
        onChange={(e) => setF({ ...f, password: e.target.value })}
      />
      <Input
        type={showPw ? "text" : "password"}
        placeholder="Confirm password *"
        value={f.confirm}
        onChange={(e) => setF({ ...f, confirm: e.target.value })}
      />
      <select
        value={f.role}
        onChange={(e) => setF({ ...f, role: e.target.value as AppRole })}
        className="rounded-lg border border-[var(--op-line-strong)] bg-white/5 px-3 py-2 text-sm text-white"
      >
        {ROLES.map((r) => (
          <option key={r} value={r}>
            {r}
          </option>
        ))}
      </select>
      <Input
        placeholder="Studio / Department"
        value={f.studio}
        onChange={(e) => setF({ ...f, studio: e.target.value })}
      />
      <Input
        placeholder="Language (e.g. en)"
        value={f.language}
        onChange={(e) => setF({ ...f, language: e.target.value })}
      />
      <Input
        placeholder="Timezone (e.g. Asia/Kolkata)"
        value={f.timezone}
        onChange={(e) => setF({ ...f, timezone: e.target.value })}
      />
      <textarea
        placeholder="Internal notes"
        value={f.notes}
        onChange={(e) => setF({ ...f, notes: e.target.value })}
        className="col-span-full h-20 rounded-lg border border-[var(--op-line-strong)] bg-white/5 px-3 py-2 text-sm text-white placeholder:text-white/30"
      />
      <div className="col-span-full flex items-center justify-between">
        <label className="inline-flex items-center gap-2 text-xs text-white/50">
          <input type="checkbox" checked={showPw} onChange={(e) => setShowPw(e.target.checked)} />
          Show passwords
        </label>
        <div className="flex gap-2">
          <Btn onClick={onCancel}>
            <X className="h-3 w-3" />
            Cancel
          </Btn>
          <Btn variant="primary" onClick={submit}>
            <Check className="h-3 w-3" />
            Create user
          </Btn>
        </div>
      </div>
    </div>
  );
}

function InviteUserForm({
  onCancel,
  onSubmit,
}: {
  onCancel: () => void;
  onSubmit: (email: string, role: AppRole) => void;
}) {
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<AppRole>("staff");
  return (
    <div className="grid gap-2 border-b border-white/5 bg-white/[0.02] p-4 md:grid-cols-[2fr_1fr_auto]">
      <Input
        placeholder="invitee@email.com"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
      />
      <select
        value={role}
        onChange={(e) => setRole(e.target.value as AppRole)}
        className="rounded-lg border border-[var(--op-line-strong)] bg-white/5 px-3 py-2 text-sm text-white"
      >
        {ROLES.map((r) => (
          <option key={r} value={r}>
            {r}
          </option>
        ))}
      </select>
      <div className="flex gap-2">
        <Btn variant="primary" onClick={() => email && onSubmit(email, role)}>
          <Mail className="h-3 w-3" />
          Send invite
        </Btn>
        <Btn onClick={onCancel}>
          <X className="h-3 w-3" />
        </Btn>
      </div>
    </div>
  );
}

/* ────────────────────────────────────────────────────────────── SUBS */
function SubsTab() {
  const [rows, setRows] = useState<(Subscription & { studio?: string })[]>([]);
  const load = async () => {
    const { data } = await supabase
      .from("subscriptions")
      .select("*, studios(name)")
      .order("amount", { ascending: false });
    setRows((data || []).map((x: any) => ({ ...x, studio: x.studios?.name })));
  };
  useEffect(() => {
    load();
  }, []);
  const setStatus = async (id: string, status: string) => {
    await supabase.from("subscriptions").update({ status }).eq("id", id);
    load();
  };
  return (
    <Card>
      <div className="flex items-center justify-between border-b border-white/5 px-5 py-4">
        <h2 className="text-sm font-medium">Subscriptions</h2>
        <span className="text-xs text-white/40">
          MRR{" "}
          {inr(rows.filter((r) => r.status === "active").reduce((a, x) => a + Number(x.amount), 0))}
        </span>
      </div>
      <table className="w-full text-sm">
        <thead className="bg-white/[0.02] text-[11px] uppercase tracking-widest text-white/40">
          <tr>
            <th className="px-5 py-3 text-left font-medium">Studio</th>
            <th className="px-5 py-3 text-left font-medium">Plan</th>
            <th className="px-5 py-3 text-left font-medium">Amount</th>
            <th className="px-5 py-3 text-left font-medium">Renews</th>
            <th className="px-5 py-3 text-left font-medium">Status</th>
            <th className="px-5 py-3 text-right"></th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id} className="border-t border-white/5">
              <td className="px-5 py-3 font-medium">{r.studio}</td>
              <td className="px-5 py-3 text-white/60">{r.plan}</td>
              <td className="px-5 py-3 text-white/80">{inr(Number(r.amount))}</td>
              <td className="px-5 py-3 text-[11px] text-white/40">
                {r.renews_at ? new Date(r.renews_at).toLocaleDateString() : "—"}
              </td>
              <td className="px-5 py-3">
                <Pill
                  tone={r.status === "active" ? "green" : r.status === "trialing" ? "blue" : "rose"}
                >
                  {r.status}
                </Pill>
              </td>
              <td className="px-5 py-3 text-right">
                <div className="inline-flex gap-1">
                  <Btn onClick={() => setStatus(r.id, "active")}>Activate</Btn>
                  <Btn onClick={() => setStatus(r.id, "past_due")}>Past-due</Btn>
                  <Btn variant="danger" onClick={() => setStatus(r.id, "canceled")}>
                    Cancel
                  </Btn>
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </Card>
  );
}

/* ────────────────────────────────────────────────────────────── TEMPLATES */
function TemplatesTab({ query }: { query: string }) {
  const [rows, setRows] = useState<Template[]>([]);
  const [creating, setCreating] = useState(false);
  const [nf, setNf] = useState({ name: "", category: "Wedding" });
  const load = async () => {
    const { data } = await supabase
      .from("templates")
      .select("*")
      .order("uses", { ascending: false });
    setRows(data || []);
  };
  useEffect(() => {
    load();
  }, []);
  const togglePub = async (r: Template) => {
    await supabase.from("templates").update({ published: !r.published }).eq("id", r.id);
    load();
  };
  const del = async (id: string) => {
    if (!confirm("Delete template?")) return;
    await supabase.from("templates").delete().eq("id", id);
    load();
  };
  const create = async () => {
    if (!nf.name) return;
    await supabase.from("templates").insert(nf);
    setCreating(false);
    setNf({ name: "", category: "Wedding" });
    load();
  };
  const filtered = rows.filter((r) => !query || r.name.toLowerCase().includes(query.toLowerCase()));
  return (
    <Card>
      <div className="flex items-center justify-between border-b border-white/5 px-5 py-4">
        <h2 className="text-sm font-medium">Templates & themes</h2>
        <Btn variant="primary" onClick={() => setCreating(true)}>
          <Plus className="h-3 w-3" />
          New template
        </Btn>
      </div>
      {creating && (
        <div className="grid gap-2 border-b border-white/5 bg-white/[0.02] p-4 md:grid-cols-[2fr_1fr_auto]">
          <Input
            placeholder="Template name"
            value={nf.name}
            onChange={(e) => setNf({ ...nf, name: e.target.value })}
          />
          <select
            value={nf.category}
            onChange={(e) => setNf({ ...nf, category: e.target.value })}
            className="rounded-lg border border-[var(--op-line-strong)] bg-white/5 px-3 py-2 text-sm text-white"
          >
            <option>Wedding</option>
            <option>Sangeet</option>
            <option>Reception</option>
            <option>STD</option>
            <option>Engagement</option>
          </select>
          <div className="flex gap-2">
            <Btn variant="primary" onClick={create}>
              <Check className="h-3 w-3" />
              Create
            </Btn>
            <Btn onClick={() => setCreating(false)}>
              <X className="h-3 w-3" />
            </Btn>
          </div>
        </div>
      )}
      <div className="grid gap-3 p-5 md:grid-cols-2 lg:grid-cols-3">
        {filtered.map((t) => (
          <div
            key={t.id}
            className="rounded-2xl border border-[var(--op-line-strong)] bg-white/[0.02] p-4"
          >
            <div className="mb-3 flex h-32 items-center justify-center rounded-xl bg-gradient-to-br from-[var(--op-brand)]/30 via-purple-500/20 to-rose-500/20 text-3xl font-semibold text-white/80">
              {t.name.slice(0, 1)}
            </div>
            <div className="flex items-start justify-between">
              <div>
                <div className="text-sm font-medium">{t.name}</div>
                <div className="text-[11px] text-white/40">
                  {t.category} · {t.uses} uses
                </div>
              </div>
              <Pill tone={t.published ? "green" : "gray"}>{t.published ? "Live" : "Draft"}</Pill>
            </div>
            <div className="mt-3 flex gap-2">
              <Btn onClick={() => togglePub(t)}>{t.published ? "Unpublish" : "Publish"}</Btn>
              <Btn variant="danger" onClick={() => del(t.id)}>
                <Trash2 className="h-3 w-3" />
              </Btn>
            </div>
          </div>
        ))}
      </div>
    </Card>
  );
}

/* ────────────────────────────────────────────────────────────── DOMAINS */
function DomainsTab({ query }: { query: string }) {
  const [rows, setRows] = useState<(Domain & { studio?: string })[]>([]);
  const load = async () => {
    const { data } = await supabase
      .from("domains")
      .select("*, studios(name)")
      .order("created_at", { ascending: false });
    setRows((data || []).map((x: any) => ({ ...x, studio: x.studios?.name })));
  };
  useEffect(() => {
    load();
  }, []);
  const verify = async (d: Domain) => {
    await supabase
      .from("domains")
      .update({ verified: !d.verified, ssl: !d.verified })
      .eq("id", d.id);
    load();
  };
  const del = async (id: string) => {
    await supabase.from("domains").delete().eq("id", id);
    load();
  };
  const filtered = rows.filter((r) => !query || r.domain.includes(query.toLowerCase()));
  return (
    <Card>
      <div className="flex items-center justify-between border-b border-white/5 px-5 py-4">
        <h2 className="text-sm font-medium">Domains</h2>
        <span className="text-xs text-white/40">
          {filtered.filter((r) => r.verified).length}/{filtered.length} verified
        </span>
      </div>
      <table className="w-full text-sm">
        <thead className="bg-white/[0.02] text-[11px] uppercase tracking-widest text-white/40">
          <tr>
            <th className="px-5 py-3 text-left font-medium">Domain</th>
            <th className="px-5 py-3 text-left font-medium">Studio</th>
            <th className="px-5 py-3 text-left font-medium">Verified</th>
            <th className="px-5 py-3 text-left font-medium">SSL</th>
            <th className="px-5 py-3 text-right"></th>
          </tr>
        </thead>
        <tbody>
          {filtered.map((d) => (
            <tr key={d.id} className="border-t border-white/5">
              <td className="px-5 py-3 font-mono text-xs text-white/80">{d.domain}</td>
              <td className="px-5 py-3 text-white/60">{d.studio}</td>
              <td className="px-5 py-3">
                {d.verified ? (
                  <Pill tone="green">
                    <CheckCircle2 className="h-3 w-3" />
                    Yes
                  </Pill>
                ) : (
                  <Pill tone="amber">
                    <AlertTriangle className="h-3 w-3" />
                    Pending
                  </Pill>
                )}
              </td>
              <td className="px-5 py-3">
                {d.ssl ? <Pill tone="green">Active</Pill> : <Pill tone="gray">—</Pill>}
              </td>
              <td className="px-5 py-3 text-right">
                <div className="inline-flex gap-1">
                  <Btn onClick={() => verify(d)}>{d.verified ? "Unverify" : "Verify"}</Btn>
                  <Btn variant="danger" onClick={() => del(d.id)}>
                    <Trash2 className="h-3 w-3" />
                  </Btn>
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </Card>
  );
}

/* ────────────────────────────────────────────────────────────── STORAGE */
function StorageTab() {
  const [rows, setRows] = useState<Studio[]>([]);
  useEffect(() => {
    (async () => {
      const { data } = await supabase
        .from("studios")
        .select("*")
        .order("storage_gb", { ascending: false });
      setRows(data || []);
    })();
  }, []);
  const total = rows.reduce((a, x) => a + Number(x.storage_gb), 0);
  return (
    <div className="space-y-6">
      <div className="grid gap-4 md:grid-cols-3">
        <Card className="p-5">
          <div className="text-[11px] uppercase tracking-widest text-white/40">Total used</div>
          <div className="mt-1 text-2xl font-semibold">{total.toFixed(1)} GB</div>
          <div className="mt-1 text-[11px] text-white/50">Across all tenants</div>
        </Card>
        <Card className="p-5">
          <div className="text-[11px] uppercase tracking-widest text-white/40">Est. R2 cost</div>
          <div className="mt-1 text-2xl font-semibold">${(total * 0.015).toFixed(2)}/mo</div>
          <div className="mt-1 text-[11px] text-white/50">at $0.015/GB</div>
        </Card>
        <Card className="p-5">
          <div className="text-[11px] uppercase tracking-widest text-white/40">Top consumer</div>
          <div className="mt-1 text-2xl font-semibold">{rows[0]?.name || "—"}</div>
          <div className="mt-1 text-[11px] text-white/50">{rows[0]?.storage_gb || 0} GB</div>
        </Card>
      </div>
      <Card>
        <div className="flex items-center justify-between border-b border-white/5 px-5 py-4">
          <h2 className="text-sm font-medium">Storage by studio</h2>
        </div>
        <div className="p-5 space-y-3">
          {rows.map((r) => {
            const pct = total ? (Number(r.storage_gb) / total) * 100 : 0;
            return (
              <div key={r.id}>
                <div className="mb-1 flex items-center justify-between text-xs">
                  <span>{r.name}</span>
                  <span className="text-white/50">
                    {r.storage_gb} GB · {pct.toFixed(1)}%
                  </span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-white/5">
                  <div
                    className="h-full bg-gradient-to-r from-[var(--op-brand)] to-purple-500"
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </Card>
    </div>
  );
}

/* ────────────────────────────────────────────────────────────── COUPONS */
function CouponsTab({ query }: { query: string }) {
  const [rows, setRows] = useState<Coupon[]>([]);
  const [creating, setCreating] = useState(false);
  const [nf, setNf] = useState({ code: "", percent_off: 10 });
  const load = async () => {
    const { data } = await supabase
      .from("coupons")
      .select("*")
      .order("created_at", { ascending: false });
    setRows(data || []);
  };
  useEffect(() => {
    load();
  }, []);
  const toggle = async (c: Coupon) => {
    await supabase.from("coupons").update({ active: !c.active }).eq("id", c.id);
    load();
  };
  const del = async (id: string) => {
    await supabase.from("coupons").delete().eq("id", id);
    load();
  };
  const create = async () => {
    if (!nf.code) return;
    await supabase
      .from("coupons")
      .insert({ code: nf.code.toUpperCase(), percent_off: Number(nf.percent_off) });
    setCreating(false);
    setNf({ code: "", percent_off: 10 });
    load();
  };
  const filtered = rows.filter((r) => !query || r.code.toLowerCase().includes(query.toLowerCase()));
  return (
    <Card>
      <div className="flex items-center justify-between border-b border-white/5 px-5 py-4">
        <h2 className="text-sm font-medium">Coupons & offers</h2>
        <Btn variant="primary" onClick={() => setCreating(true)}>
          <Plus className="h-3 w-3" />
          New coupon
        </Btn>
      </div>
      {creating && (
        <div className="grid gap-2 border-b border-white/5 bg-white/[0.02] p-4 md:grid-cols-[2fr_1fr_auto]">
          <Input
            placeholder="PROMO50"
            value={nf.code}
            onChange={(e) => setNf({ ...nf, code: e.target.value })}
          />
          <Input
            type="number"
            placeholder="50"
            value={nf.percent_off}
            onChange={(e) => setNf({ ...nf, percent_off: Number(e.target.value) })}
          />
          <div className="flex gap-2">
            <Btn variant="primary" onClick={create}>
              <Check className="h-3 w-3" />
              Create
            </Btn>
            <Btn onClick={() => setCreating(false)}>
              <X className="h-3 w-3" />
            </Btn>
          </div>
        </div>
      )}
      <table className="w-full text-sm">
        <thead className="bg-white/[0.02] text-[11px] uppercase tracking-widest text-white/40">
          <tr>
            <th className="px-5 py-3 text-left font-medium">Code</th>
            <th className="px-5 py-3 text-left font-medium">% off</th>
            <th className="px-5 py-3 text-left font-medium">Redemptions</th>
            <th className="px-5 py-3 text-left font-medium">Expires</th>
            <th className="px-5 py-3 text-left font-medium">Status</th>
            <th className="px-5 py-3 text-right"></th>
          </tr>
        </thead>
        <tbody>
          {filtered.map((c) => (
            <tr key={c.id} className="border-t border-white/5">
              <td className="px-5 py-3 font-mono text-xs text-white/80">{c.code}</td>
              <td className="px-5 py-3 text-white/80">{c.percent_off}%</td>
              <td className="px-5 py-3 text-white/60">{c.redemptions}</td>
              <td className="px-5 py-3 text-[11px] text-white/40">
                {c.expires_at ? new Date(c.expires_at).toLocaleDateString() : "Never"}
              </td>
              <td className="px-5 py-3">
                <Pill tone={c.active ? "green" : "gray"}>{c.active ? "Active" : "Off"}</Pill>
              </td>
              <td className="px-5 py-3 text-right">
                <div className="inline-flex gap-1">
                  <Btn onClick={() => toggle(c)}>{c.active ? "Disable" : "Enable"}</Btn>
                  <Btn variant="danger" onClick={() => del(c.id)}>
                    <Trash2 className="h-3 w-3" />
                  </Btn>
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </Card>
  );
}

/* ────────────────────────────────────────────────────────────── SUPPORT */
function SupportTab({ query }: { query: string }) {
  const [rows, setRows] = useState<(Ticket & { studio?: string })[]>([]);
  const load = async () => {
    const { data } = await supabase
      .from("support_tickets")
      .select("*, studios(name)")
      .order("created_at", { ascending: false });
    setRows((data || []).map((x: any) => ({ ...x, studio: x.studios?.name })));
  };
  useEffect(() => {
    load();
  }, []);
  const setStatus = async (id: string, status: string) => {
    await supabase.from("support_tickets").update({ status }).eq("id", id);
    load();
  };
  const del = async (id: string) => {
    await supabase.from("support_tickets").delete().eq("id", id);
    load();
  };
  const filtered = rows.filter(
    (r) =>
      !query ||
      r.subject.toLowerCase().includes(query.toLowerCase()) ||
      r.requester_email?.toLowerCase().includes(query.toLowerCase()),
  );
  return (
    <Card>
      <div className="flex items-center justify-between border-b border-white/5 px-5 py-4">
        <h2 className="text-sm font-medium">Support tickets</h2>
        <span className="text-xs text-white/40">
          {filtered.filter((r) => r.status === "open").length} open
        </span>
      </div>
      <table className="w-full text-sm">
        <thead className="bg-white/[0.02] text-[11px] uppercase tracking-widest text-white/40">
          <tr>
            <th className="px-5 py-3 text-left font-medium">Subject</th>
            <th className="px-5 py-3 text-left font-medium">Studio</th>
            <th className="px-5 py-3 text-left font-medium">Requester</th>
            <th className="px-5 py-3 text-left font-medium">Priority</th>
            <th className="px-5 py-3 text-left font-medium">Status</th>
            <th className="px-5 py-3 text-right"></th>
          </tr>
        </thead>
        <tbody>
          {filtered.map((t) => (
            <tr key={t.id} className="border-t border-white/5">
              <td className="px-5 py-3">{t.subject}</td>
              <td className="px-5 py-3 text-white/60">{t.studio || "—"}</td>
              <td className="px-5 py-3 text-white/60">{t.requester_email}</td>
              <td className="px-5 py-3">
                <Pill
                  tone={t.priority === "urgent" ? "rose" : t.priority === "high" ? "amber" : "gray"}
                >
                  {t.priority}
                </Pill>
              </td>
              <td className="px-5 py-3">
                <Pill
                  tone={t.status === "open" ? "blue" : t.status === "resolved" ? "green" : "amber"}
                >
                  {t.status}
                </Pill>
              </td>
              <td className="px-5 py-3 text-right">
                <div className="inline-flex gap-1">
                  <Btn onClick={() => setStatus(t.id, "pending")}>Pending</Btn>
                  <Btn onClick={() => setStatus(t.id, "resolved")}>Resolve</Btn>
                  <Btn variant="danger" onClick={() => del(t.id)}>
                    <Trash2 className="h-3 w-3" />
                  </Btn>
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </Card>
  );
}

/* ────────────────────────────────────────────────────────────── SECURITY */
function SecurityTab() {
  const listFn = useServerFn(adminListSecurityEvents);
  const [rows, setRows] = useState<SecurityEventRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [filter, setFilter] = useState<string>("");

  async function refresh() {
    setLoading(true);
    try {
      const data = await listFn({ data: { limit: 200, eventType: filter || undefined } });
      setRows(data);
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "Failed to load");
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    void refresh(); /* eslint-disable-next-line react-hooks/exhaustive-deps */
  }, [filter]);

  const sevTint = (s: string) =>
    s === "critical"
      ? "text-rose-300 bg-rose-400/10 border-rose-400/30"
      : s === "warn"
        ? "text-amber-300 bg-amber-400/10 border-amber-400/30"
        : "text-white/60 bg-white/5 border-white/10";

  return (
    <div className="rounded-2xl border border-[var(--op-line-strong)] bg-white/[0.02]">
      <div className="flex items-center justify-between border-b border-[var(--op-line-strong)] px-5 py-3">
        <div className="flex items-center gap-2 text-sm text-white/70">
          <Shield className="h-4 w-4" /> Security events
          <span className="ml-2 text-xs text-white/40">{rows.length}</span>
        </div>
        <div className="flex items-center gap-2">
          <select
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            className="rounded-lg border border-[var(--op-line-strong)] bg-white/5 px-2 py-1 text-xs text-white/70"
          >
            <option value="">All events</option>
            <option value="rate_limit_exceeded">Rate limit exceeded</option>
            <option value="auth_failed">Auth failed</option>
            <option value="admin_action">Admin action</option>
          </select>
          <button
            onClick={() => void refresh()}
            disabled={loading}
            className="inline-flex items-center gap-1 rounded-lg border border-[var(--op-line-strong)] bg-white/5 px-2 py-1 text-xs text-white/70 hover:bg-white/10"
          >
            <RefreshCw className={`h-3 w-3 ${loading ? "animate-spin" : ""}`} /> Refresh
          </button>
        </div>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead className="text-left text-white/40">
            <tr>
              <th className="px-5 py-2 font-medium">Time</th>
              <th className="px-3 py-2 font-medium">Severity</th>
              <th className="px-3 py-2 font-medium">Event</th>
              <th className="px-3 py-2 font-medium">Bucket</th>
              <th className="px-3 py-2 font-medium">Route</th>
              <th className="px-3 py-2 font-medium">Identity</th>
              <th className="px-3 py-2 font-medium">IP</th>
            </tr>
          </thead>
          <tbody className="text-white/80">
            {rows.map((r) => (
              <tr key={r.id} className="border-t border-white/5">
                <td className="px-5 py-2 whitespace-nowrap text-white/50">
                  {new Date(r.created_at).toLocaleString()}
                </td>
                <td className="px-3 py-2">
                  <span
                    className={`rounded-md border px-1.5 py-0.5 text-[10px] ${sevTint(r.severity)}`}
                  >
                    {r.severity}
                  </span>
                </td>
                <td className="px-3 py-2">{r.event_type}</td>
                <td className="px-3 py-2 text-white/60">{r.bucket ?? "—"}</td>
                <td className="px-3 py-2 text-white/60">{r.route ?? "—"}</td>
                <td className="px-3 py-2 text-white/60">{r.email ?? r.user_id ?? "—"}</td>
                <td className="px-3 py-2 text-white/60">{r.ip ?? "—"}</td>
              </tr>
            ))}
            {rows.length === 0 && !loading && (
              <tr>
                <td colSpan={7} className="px-5 py-8 text-center text-white/40">
                  No security events yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/* ────────────────────────────────────────────────────────────── SYSTEM HEALTH */
function SystemHealthTab() {
  const fn = useServerFn(getSystemHealth);
  const [data, setData] = useState<SystemHealth | null>(null);
  const [loading, setLoading] = useState(false);

  async function refresh() {
    setLoading(true);
    try {
      setData(await fn());
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "Failed to load");
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    void refresh();
    const id = setInterval(refresh, 15000);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!data) {
    return (
      <div className="rounded-2xl border border-[var(--op-line-strong)] bg-white/[0.02] p-6 text-sm text-white/50">
        Loading system health…
      </div>
    );
  }

  const Pill = ({ ok, label }: { ok: boolean; label: string }) => (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs ${ok ? "border-emerald-400/30 bg-emerald-400/10 text-emerald-200" : "border-rose-400/30 bg-rose-400/10 text-rose-200"}`}
    >
      {ok ? <CheckCircle2 className="h-3 w-3" /> : <AlertTriangle className="h-3 w-3" />} {label}
    </span>
  );
  const bytes = (n: number | null) =>
    n == null ? "—" : `${(n / (1024 * 1024 * 1024)).toFixed(2)} GB`;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Pill ok={data.checks.database.ok} label={`Database · ${data.checks.database.ms}ms`} />
          <Pill ok={data.checks.auth.ok} label="Auth" />
          <Pill ok={data.checks.storage.ok} label={`Storage · ${data.checks.storage.provider}`} />
          <Pill ok={data.checks.rate_limits.ok} label="Rate limiter" />
          <span className="rounded-full border border-white/10 bg-white/[0.03] px-2.5 py-1 text-xs text-white/60">
            env: {data.env}
          </span>
          <span className="rounded-full border border-white/10 bg-white/[0.03] px-2.5 py-1 text-xs text-white/60">
            version: {data.version}
          </span>
        </div>
        <button
          onClick={() => void refresh()}
          disabled={loading}
          className="inline-flex items-center gap-1 rounded-lg border border-[var(--op-line-strong)] bg-white/5 px-2.5 py-1 text-xs text-white/70 hover:bg-white/10"
        >
          <RefreshCw className={`h-3 w-3 ${loading ? "animate-spin" : ""}`} /> Refresh
        </button>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <div className="rounded-2xl border border-[var(--op-line-strong)] bg-white/[0.02] p-5">
          <div className="text-xs text-white/50">Security events · 24h</div>
          <div className="mt-2 text-3xl font-semibold">{data.recent_events}</div>
          <div className="mt-1 text-xs text-white/40">
            Rate-limit violations: {data.rate_limit_violations_24h}
          </div>
        </div>
        <div className="rounded-2xl border border-[var(--op-line-strong)] bg-white/[0.02] p-5">
          <div className="text-xs text-white/50">Storage in use</div>
          <div className="mt-2 text-3xl font-semibold">{bytes(data.storage_bytes)}</div>
          <div className="mt-1 text-xs text-white/40">Bucket: {data.checks.storage.bucket}</div>
        </div>
        <div className="rounded-2xl border border-[var(--op-line-strong)] bg-white/[0.02] p-5">
          <div className="text-xs text-white/50">Queues</div>
          <div className="mt-2 text-3xl font-semibold">
            {data.queues.reduce((a, q) => a + q.pending + q.running, 0)}
          </div>
          <div className="mt-1 text-xs text-white/40">pending + running across all workers</div>
        </div>
      </div>

      <div className="rounded-2xl border border-[var(--op-line-strong)] bg-white/[0.02]">
        <div className="border-b border-[var(--op-line-strong)] px-5 py-3 text-sm text-white/70">
          Queue status
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="text-left text-white/40">
              <tr>
                <th className="px-5 py-2 font-medium">Kind</th>
                <th className="px-3 py-2 font-medium">Pending</th>
                <th className="px-3 py-2 font-medium">Running</th>
                <th className="px-3 py-2 font-medium">Failed</th>
                <th className="px-3 py-2 font-medium">Done</th>
              </tr>
            </thead>
            <tbody className="text-white/80">
              {data.queues.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-5 py-8 text-center text-white/40">
                    No jobs have been enqueued yet.
                  </td>
                </tr>
              )}
              {data.queues.map((q) => (
                <tr key={q.kind} className="border-t border-white/5">
                  <td className="px-5 py-2">{q.kind}</td>
                  <td className="px-3 py-2">{q.pending}</td>
                  <td className="px-3 py-2">{q.running}</td>
                  <td className={`px-3 py-2 ${q.failed ? "text-rose-300" : ""}`}>{q.failed}</td>
                  <td className="px-3 py-2 text-white/50">{q.done}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
