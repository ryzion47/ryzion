import { motion } from "motion/react";
import { toast } from "sonner";
import { Layout, useSessionUser } from "./shell";
import { planMeetsMinimum } from "@/lib/pricing.config";
import {
  Plus,
  Search,
  MapPin,
  Award,
  TrendingUp,
  CheckCircle2,
  XCircle,
  DollarSign,
  Fingerprint,
  Trash2,
  X,
  Loader2,
  UserPlus,
  KeyRound,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import {
  listTeamMembers,
  createTeamMember,
  updateTeamMember,
  deleteTeamMember,
  listAttendance,
  markAttendance,
} from "@/lib/team.functions";
import {
  getStaffAccess,
  setStaffModuleAccess,
  applyStaffPreset,
  STAFF_TOGGLEABLE_MODULES,
  STAFF_ROLE_PRESETS,
} from "@/lib/staff-access.functions";
import { useConfirm } from "@/components/ui/confirm";
import { A11yDialog } from "@/components/ui/a11y-dialog";
import { emailProblem, phoneProblem } from "@/lib/contact-validation";

type Member = Awaited<ReturnType<typeof listTeamMembers>>[number];
type Attn = Awaited<ReturnType<typeof listAttendance>>[number];

const TINTS = [
  "from-rose-400 to-orange-300",
  "from-violet-400 to-indigo-300",
  "from-emerald-400 to-teal-300",
  "from-sky-400 to-cyan-300",
  "from-fuchsia-400 to-pink-300",
  "from-amber-400 to-yellow-300",
];

const rupee = (n: number) => `₹${Math.round(n).toLocaleString("en-IN")}`;

const ATTENDANCE_LABEL = {
  present: "Present",
  half_day: "Half day",
  leave: "On leave",
  absent: "Absent",
} as const;

export function TeamPage() {
  const confirm = useConfirm();
  const { user } = useSessionUser();
  const isStaff = user?.role === "staff";
  // Payroll & compensation is a Growth-plan feature (see BUSINESS_PLANS). Below Growth the tab,
  // the monthly-payroll figure and the salary field are hidden. This is UI gating; the numbers
  // still live on team_members, so it's a feature toggle, not a security boundary.
  const isGrowth = planMeetsMinimum(user?.plan, "GROWTH");
  const _list = useServerFn(listTeamMembers);
  const _create = useServerFn(createTeamMember);
  const _update = useServerFn(updateTeamMember);
  const _delete = useServerFn(deleteTeamMember);
  const _listAttn = useServerFn(listAttendance);
  const _mark = useServerFn(markAttendance);

  const [tab, setTab] = useState<"staff" | "attendance" | "payroll">("staff");
  const [members, setMembers] = useState<Member[]>([]);
  const [attendance, setAttendance] = useState<Attn[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");
  const [modal, setModal] = useState(false);
  const [staffCreds, setStaffCreds] = useState<{ email: string; password: string } | null>(null);
  const [accessMember, setAccessMember] = useState<Member | null>(null);

  const today = new Date().toISOString().slice(0, 10);

  const refresh = async () => {
    setLoading(true);
    try {
      const [m, a] = await Promise.all([_list(), _listAttn({ data: { day: today } })]);
      setMembers(m);
      setAttendance(a);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const attnByMember = useMemo(() => {
    const map = new Map<string, Attn>();
    for (const a of attendance) map.set(a.member_id, a);
    return map;
  }, [attendance]);

  const filtered = members.filter(
    (m) =>
      !query ||
      m.full_name.toLowerCase().includes(query.toLowerCase()) ||
      (m.role || "").toLowerCase().includes(query.toLowerCase()),
  );

  const presentCount = attendance.filter(
    (a) => a.status === "present" || a.status === "half_day",
  ).length;
  const monthlyPayroll = members.reduce((s, m) => s + Number(m.base_salary || 0), 0);

  const setStatus = async (id: string, status: "present" | "absent" | "leave" | "half_day") => {
    await _mark({ data: { member_id: id, status } });
    await refresh();
  };

  const removeMember = async (id: string) => {
    // Say who: "Remove this team member?" gave no way to check the right row (ISSUE-073).
    const who = members.find((m) => m.id === id)?.full_name?.trim() || "this team member";
    if (
      !(await confirm({
        title: `Remove ${who}?`,
        description: "They come off your team list. This can't be undone.",
        confirmLabel: `Remove ${who === "this team member" ? "member" : who.split(" ")[0]}`,
        destructive: true,
      }))
    )
      return;
    await _delete({ data: { id } });
    setMembers((prev) => prev.filter((m) => m.id !== id));
  };

  const changeLoad = async (id: string, load_pct: number) => {
    setMembers((prev) => prev.map((m) => (m.id === id ? { ...m, load_pct } : m)));
    await _update({ data: { id, load_pct } });
  };

  return (
    <Layout activePath="/app/team" breadcrumb={["Studio", "Team"]}>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-4xl font-semibold tracking-tight">Team</h1>
          <p className="mt-2 text-sm text-white/50">
            {members.length} {members.length === 1 ? "member" : "members"} · {presentCount} present
            today{isGrowth ? ` · ${rupee(monthlyPayroll)} monthly payroll` : ""}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-2 rounded-xl border border-[var(--op-line-strong)] bg-white/5 px-3 py-2 text-xs">
            <Search className="h-3.5 w-3.5 text-white/50" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Find member…"
              className="w-40 bg-transparent text-white/80 placeholder:text-white/40 focus:outline-none"
            />
          </div>
          <button
            onClick={() => setModal(true)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-white px-3 py-2 text-xs font-medium text-black hover:bg-white/90"
          >
            <Plus className="h-3.5 w-3.5" />
            Invite
          </button>
        </div>
      </div>

      <div className="mb-6 flex gap-1 rounded-2xl border border-[var(--op-line-strong)] bg-white/[0.03] p-1 text-xs">
        {(isGrowth
          ? (["staff", "attendance", "payroll"] as const)
          : (["staff", "attendance"] as const)
        ).map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={`flex-1 rounded-xl py-2 capitalize ${tab === t ? "bg-white text-black" : "text-white/60 hover:text-white"}`}
          >
            {t}
          </button>
        ))}
      </div>

      {loading && (
        <div className="flex items-center justify-center py-24 text-white/40">
          <Loader2 className="h-5 w-5 animate-spin" />
        </div>
      )}

      {!loading && members.length === 0 && (
        <div className="flex flex-col items-center justify-center rounded-3xl border border-dashed border-white/10 bg-white/[0.02] py-20 text-center">
          <UserPlus className="mb-3 h-8 w-8 text-white/30" />
          <div className="text-sm font-medium text-white/80">No team members yet</div>
          <div className="mt-1 text-xs text-white/40">
            Invite your photographers, editors, and crew to get started.
          </div>
          <button
            onClick={() => setModal(true)}
            className="mt-5 inline-flex items-center gap-1.5 rounded-xl bg-white px-4 py-2 text-xs font-medium text-black"
          >
            <Plus className="h-3.5 w-3.5" />
            Add first member
          </button>
        </div>
      )}

      {!loading && members.length > 0 && tab === "staff" && (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filtered.map((s, i) => {
            const present = attnByMember.get(s.id)?.status === "present";
            return (
              <motion.div
                key={s.id}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: i * 0.04 }}
                className="group relative overflow-hidden rounded-3xl border border-[var(--op-line-strong)] bg-white/[0.03] p-5 backdrop-blur-xl transition hover:border-white/20"
              >
                <div
                  className={`absolute -right-12 -top-12 h-32 w-32 rounded-full bg-gradient-to-br ${s.tint} opacity-20 blur-2xl`}
                />
                <div className="relative flex items-start gap-3">
                  <div
                    className={`h-12 w-12 flex-shrink-0 rounded-2xl bg-gradient-to-br ${s.tint}`}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 text-sm font-medium">
                      {s.full_name}
                      <span
                        className={`h-1.5 w-1.5 rounded-full ${present ? "bg-emerald-400" : "bg-white/20"}`}
                      />
                      {(s as any).access_role && (
                        <span
                          className={`rounded-full px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide ${
                            (s as any).access_role === "manager"
                              ? "bg-indigo-500/15 text-indigo-300"
                              : (s as any).access_role === "hr"
                                ? "bg-teal-500/15 text-teal-300"
                                : "bg-white/10 text-white/50"
                          }`}
                        >
                          {(s as any).access_role === "manager"
                            ? "Manager"
                            : (s as any).access_role === "hr"
                              ? "HR"
                              : "Custom"}
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-white/50">{s.role}</div>
                    {s.city && (
                      <div className="mt-1 text-[10px] text-white/40">
                        <MapPin className="mb-0.5 mr-0.5 inline h-2.5 w-2.5" />
                        {s.city}
                      </div>
                    )}
                  </div>
                  <div className="text-right text-[10px] text-white/50">
                    <Award className="mb-0.5 ml-auto h-3 w-3 text-amber-300" />
                    {Number(s.rating || 0).toFixed(1)}
                  </div>
                </div>
                <div className="mt-5">
                  <div className="flex items-center justify-between text-[11px] text-white/50">
                    {/* Set by hand, not worked out from projects: say so, so "1 active
                        project" beside "0%" doesn't read as a contradiction (ISSUE-058). */}
                    <span title="Set this yourself. It isn't calculated from projects.">
                      Workload (set by you)
                    </span>
                    <span className="text-white/80">{s.load_pct}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={s.load_pct}
                    onChange={(e) => changeLoad(s.id, Number(e.target.value))}
                    className="mt-1.5 w-full accent-white"
                  />
                </div>
                <div className="mt-3 flex items-center justify-between border-t border-white/5 pt-3 text-[11px] text-white/50">
                  <span>
                    <TrendingUp className="mb-0.5 mr-1 inline h-3 w-3" />
                    {s.jobs_count ?? 0} active {s.jobs_count === 1 ? "project" : "projects"}
                  </span>
                  {!isStaff && (
                    <div className="flex items-center gap-1.5">
                      {(s as any).user_id && (
                        <button
                          onClick={() => setAccessMember(s)}
                          title="Manage module access"
                          className="inline-flex items-center gap-1 rounded-lg border border-[var(--op-line-strong)] px-2 py-1 text-[10px] text-white/60 hover:border-white/30 hover:text-white"
                        >
                          <KeyRound className="h-3 w-3" /> Access
                        </button>
                      )}
                      <button
                        onClick={() => removeMember(s.id)}
                        aria-label={`Remove ${s.full_name}`}
                        title={`Remove ${s.full_name}`}
                        className="rounded-lg border border-[var(--op-line-strong)] px-2 py-1 text-[10px] text-white/60 hover:border-rose-400/40 hover:text-rose-300"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  )}
                </div>
              </motion.div>
            );
          })}
        </div>
      )}

      {!loading && members.length > 0 && tab === "attendance" && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
            {[
              [
                "Present",
                attendance.filter((a) => a.status === "present").length,
                "text-emerald-300",
              ],
              ["On leave", attendance.filter((a) => a.status === "leave").length, "text-amber-300"],
              ["Absent", attendance.filter((a) => a.status === "absent").length, "text-rose-300"],
              [
                "Half-day",
                attendance.filter((a) => a.status === "half_day").length,
                "text-[#a8bcff]",
              ],
            ].map(([k, v, c]: any) => (
              <div
                key={k}
                className="rounded-2xl border border-[var(--op-line-strong)] bg-white/[0.03] p-5 backdrop-blur-xl"
              >
                <div className="text-[11px] uppercase tracking-widest text-white/40">{k}</div>
                <div className={`mt-2 text-3xl font-semibold ${c}`}>{v}</div>
              </div>
            ))}
          </div>
          <div className="rounded-3xl border border-[var(--op-line-strong)] bg-white/[0.03] p-5 backdrop-blur-xl">
            <h2 className="mb-4 inline-flex items-center gap-2 text-sm font-medium">
              <Fingerprint className="h-4 w-4" />
              Today · {new Date().toLocaleDateString("en-IN", { day: "numeric", month: "short" })}
            </h2>
            <div className="space-y-2">
              {members.map((s) => {
                const a = attnByMember.get(s.id);
                return (
                  <div
                    key={s.id}
                    className="flex items-center gap-3 rounded-xl border border-white/5 bg-white/[0.02] p-3"
                  >
                    <div className={`h-8 w-8 rounded-lg bg-gradient-to-br ${s.tint}`} />
                    <div className="flex-1">
                      <div className="text-sm">{s.full_name}</div>
                      <div className="text-[10px] text-white/40">{s.role}</div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      {(["present", "half_day", "leave", "absent"] as const).map((st) => {
                        const active = a?.status === st;
                        const label =
                          st === "half_day"
                            ? "½"
                            : st === "present"
                              ? "P"
                              : st === "leave"
                                ? "L"
                                : "A";
                        const tone =
                          active && st === "present"
                            ? "bg-emerald-400/20 border-emerald-400/40 text-emerald-200"
                            : active && st === "leave"
                              ? "bg-amber-400/20 border-amber-400/40 text-amber-200"
                              : active && st === "absent"
                                ? "bg-rose-400/20 border-rose-400/40 text-rose-200"
                                : active
                                  ? "bg-white/10 border-white/30 text-white"
                                  : "border-white/10 text-white/50 hover:border-white/30";
                        return (
                          <button
                            key={st}
                            onClick={() => setStatus(s.id, st)}
                            className={`h-7 w-7 rounded-lg border text-[11px] font-medium ${tone}`}
                            // Readable names, not "half_day" (ISSUE-048).
                            title={ATTENDANCE_LABEL[st]}
                            aria-label={`${ATTENDANCE_LABEL[st]}: ${s.full_name}`}
                            aria-pressed={active}
                          >
                            {label}
                          </button>
                        );
                      })}
                      {a?.status === "present" && (
                        <CheckCircle2 className="ml-1 h-3.5 w-3.5 text-emerald-300" />
                      )}
                      {a?.status === "absent" && (
                        <XCircle className="ml-1 h-3.5 w-3.5 text-rose-300" />
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {!loading && members.length > 0 && tab === "payroll" && isGrowth && (
        <div className="overflow-hidden rounded-3xl border border-[var(--op-line-strong)] bg-white/[0.03] backdrop-blur-xl">
          <div className="flex items-center justify-between border-b border-white/5 px-5 py-4">
            <div>
              <h2 className="text-sm font-medium">
                {new Date().toLocaleDateString("en-IN", { month: "long", year: "numeric" })} ·
                Payroll
              </h2>
              <div className="mt-0.5 text-[11px] text-white/40">
                Base salary from member profiles
              </div>
            </div>
            <button className="inline-flex items-center gap-1.5 rounded-xl bg-white px-3 py-2 text-xs font-medium text-black">
              <DollarSign className="h-3.5 w-3.5" />
              Run payroll
            </button>
          </div>
          <table className="w-full text-sm">
            <thead className="bg-white/[0.02] text-[11px] uppercase tracking-widest text-white/40">
              <tr>
                <th className="px-5 py-3 text-left font-medium">Member</th>
                <th className="px-5 py-3 text-left font-medium">Role</th>
                <th className="px-5 py-3 text-right font-medium">Base</th>
                <th className="px-5 py-3 text-right font-medium">Net</th>
              </tr>
            </thead>
            <tbody>
              {members.map((p) => (
                <tr key={p.id} className="border-t border-white/5">
                  <td className="px-5 py-3 font-medium">{p.full_name}</td>
                  <td className="px-5 py-3 text-white/60">{p.role}</td>
                  <td className="px-5 py-3 text-right text-white/70">
                    {rupee(Number(p.base_salary || 0))}
                  </td>
                  <td className="px-5 py-3 text-right font-semibold">
                    {rupee(Number(p.base_salary || 0))}
                  </td>
                </tr>
              ))}
              <tr className="border-t border-[var(--op-line-strong)] bg-white/[0.02]">
                <td className="px-5 py-3 text-xs uppercase tracking-widest text-white/40">Total</td>
                <td colSpan={2} />
                <td className="px-5 py-3 text-right text-lg font-semibold">
                  {rupee(monthlyPayroll)}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      )}

      {modal && (
        <InviteModal
          showSalary={isGrowth}
          onClose={() => setModal(false)}
          onCreate={async (payload) => {
            try {
              const res = await _create({ data: payload });
              setMembers((prev) => [res.member as Member, ...prev]);
              setModal(false);
              if (res.login?.tempPassword) {
                setStaffCreds({ email: res.login.email, password: res.login.tempPassword });
              } else if (res.login?.existing) {
                toast.success(
                  `${payload.full_name} was linked to their existing account — they can sign in with their current password.`,
                );
              } else {
                toast.success("Team member added");
              }
            } catch (err: any) {
              toast.error(err?.message || "Could not add team member");
            }
          }}
        />
      )}

      {staffCreds && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <A11yDialog
            onClose={() => setStaffCreds(null)}
            label="Staff login created"
            className="w-full max-w-md overflow-hidden rounded-3xl border border-[var(--op-line-strong)] bg-[#0b0b12] p-6 outline-none"
          >
            <h3 className="text-lg font-semibold">Staff login created</h3>
            <p className="mt-1 text-xs text-white/50">
              Share these credentials with your team member. This password is shown only once — copy
              it now. They can change it after signing in.
            </p>
            <div className="mt-4 space-y-2">
              <div className="rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2">
                <div className="text-[10px] uppercase tracking-widest text-white/40">Email</div>
                <div className="font-mono text-sm text-white/90">{staffCreds.email}</div>
              </div>
              <div className="rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2">
                <div className="text-[10px] uppercase tracking-widest text-white/40">
                  Temporary password
                </div>
                <div className="font-mono text-sm text-white/90">{staffCreds.password}</div>
              </div>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                onClick={() => {
                  navigator.clipboard.writeText(
                    `Email: ${staffCreds.email}\nPassword: ${staffCreds.password}`,
                  );
                  toast.success("Credentials copied");
                }}
                className="rounded-xl border border-white/10 bg-white/5 px-4 py-2 text-xs font-medium text-white/70 transition hover:bg-white/10 hover:text-white"
              >
                Copy
              </button>
              <button
                onClick={() => setStaffCreds(null)}
                className="rounded-xl bg-white px-4 py-2 text-xs font-semibold text-black hover:bg-white/90"
              >
                Done
              </button>
            </div>
          </A11yDialog>
        </div>
      )}

      {accessMember && (
        <StaffAccessModal
          member={accessMember}
          onClose={() => {
            setAccessMember(null);
            refresh();
          }}
        />
      )}
    </Layout>
  );
}

function StaffAccessModal({ member, onClose }: { member: Member; onClose: () => void }) {
  const getAccessFn = useServerFn(getStaffAccess);
  const setAccessFn = useServerFn(setStaffModuleAccess);
  const applyPresetFn = useServerFn(applyStaffPreset);
  const [disabled, setDisabled] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [savingCode, setSavingCode] = useState<string | null>(null);
  const [applyingPreset, setApplyingPreset] = useState<string | null>(null);

  const applyPreset = async (preset: "manager" | "hr") => {
    setApplyingPreset(preset);
    try {
      const r = await applyPresetFn({ data: { teamMemberId: member.id, preset } });
      setDisabled(new Set(r.disabled ?? []));
      toast.success(`Applied ${STAFF_ROLE_PRESETS[preset].label} access`);
    } catch (e: any) {
      toast.error(e?.message || "Could not apply preset");
    } finally {
      setApplyingPreset(null);
    }
  };

  useEffect(() => {
    getAccessFn({ data: { teamMemberId: member.id } })
      .then((r) => setDisabled(new Set(r.disabled ?? [])))
      .catch((e: any) => toast.error(e?.message || "Failed to load access"))
      .finally(() => setLoading(false));
  }, [getAccessFn, member.id]);

  const toggle = async (code: string, enabled: boolean) => {
    setSavingCode(code);
    // Optimistic: reflect immediately, roll back on error.
    setDisabled((prev) => {
      const next = new Set(prev);
      if (enabled) next.delete(code);
      else next.add(code);
      return next;
    });
    try {
      const r = await setAccessFn({ data: { teamMemberId: member.id, module: code, enabled } });
      setDisabled(new Set(r.disabled ?? []));
    } catch (e: any) {
      toast.error(e?.message || "Could not update access");
      setDisabled((prev) => {
        const next = new Set(prev);
        if (enabled) next.add(code);
        else next.delete(code);
        return next;
      });
    } finally {
      setSavingCode(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
      <A11yDialog
        onClose={onClose}
        label="Staff access"
        className="w-full max-w-md overflow-hidden rounded-3xl border border-[var(--op-line-strong)] bg-[#0b0b12] p-6 outline-none"
      >
        <div className="mb-1 flex items-center justify-between">
          <h3 className="text-lg font-semibold">Module access</h3>
          <button onClick={onClose} className="rounded-lg p-1 text-white/60 hover:bg-white/10">
            <X className="h-4 w-4" />
          </button>
        </div>
        <p className="mb-4 text-xs text-white/50">
          Choose what <span className="text-white/80">{member.full_name}</span> can open. Dashboard
          and Settings are always available.
        </p>
        {loading ? (
          <div className="flex items-center justify-center py-10 text-white/40">
            <Loader2 className="h-5 w-5 animate-spin" />
          </div>
        ) : (
          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <span className="text-[10px] uppercase tracking-widest text-white/40">
                Quick presets
              </span>
              {(["manager", "hr"] as const).map((p) => (
                <button
                  key={p}
                  onClick={() => applyPreset(p)}
                  disabled={applyingPreset !== null}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--op-line-strong)] bg-white/5 px-2.5 py-1 text-[11px] text-white/80 hover:border-white/30 hover:text-white disabled:opacity-50"
                >
                  {applyingPreset === p && <Loader2 className="h-3 w-3 animate-spin" />}
                  {STAFF_ROLE_PRESETS[p].label}
                </button>
              ))}
            </div>
            <div className="space-y-1.5">
              {STAFF_TOGGLEABLE_MODULES.map((m) => {
                const on = !disabled.has(m.code);
                return (
                  <label
                    key={m.code}
                    className="flex cursor-pointer items-center justify-between rounded-xl border border-[var(--op-line-strong)] bg-white/[0.02] px-3 py-2.5"
                  >
                    <span className="text-[13px] text-white/80">{m.label}</span>
                    <button
                      onClick={() => toggle(m.code, !on)}
                      disabled={savingCode === m.code}
                      className={`relative h-5 w-9 rounded-full transition ${on ? "bg-[var(--op-brand)]" : "bg-white/10"} disabled:opacity-50`}
                    >
                      <span
                        className={`absolute top-0.5 h-4 w-4 rounded-full bg-white transition-all ${on ? "left-4.5" : "left-0.5"}`}
                      />
                    </button>
                  </label>
                );
              })}
            </div>
          </div>
        )}
        <div className="mt-5 flex justify-end">
          <button
            onClick={onClose}
            className="rounded-xl bg-white px-4 py-2 text-xs font-semibold text-black hover:bg-white/90"
          >
            Done
          </button>
        </div>
      </A11yDialog>
    </div>
  );
}

function InviteModal({
  onClose,
  onCreate,
  showSalary,
}: {
  onClose: () => void;
  onCreate: (p: {
    full_name: string;
    role: string;
    email?: string;
    phone?: string;
    city?: string;
    base_salary?: number;
    tint: string;
  }) => Promise<void>;
  showSalary: boolean;
}) {
  const [full_name, setName] = useState("");
  // Empty with a placeholder; it used to hold the value "Lead Photographer" (ISSUE-048).
  const [role, setRole] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [city, setCity] = useState("");
  const [base, setBase] = useState<string>("");
  const [tint, setTint] = useState(TINTS[0]);
  const [saving, setSaving] = useState(false);
  const [touched, setTouched] = useState<{ email?: boolean; phone?: boolean }>({});
  const emailErr = emailProblem(email);
  const phoneErr = phoneProblem(phone);

  const submit = async () => {
    if (!full_name.trim()) return;
    if (emailErr || phoneErr) {
      setTouched({ email: true, phone: true });
      return;
    }
    setSaving(true);
    try {
      await onCreate({
        full_name: full_name.trim(),
        role: role.trim() || "Crew",
        email: email.trim() || undefined,
        phone: phone.trim() || undefined,
        city: city.trim() || undefined,
        base_salary: base ? Number(base) : 0,
        tint,
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
      <A11yDialog
        onClose={onClose}
        label="Invite team member"
        className="w-full max-w-lg overflow-hidden rounded-3xl border border-[var(--op-line-strong)] bg-[#0b0b12] p-6 outline-none"
      >
        <div className="mb-4 flex items-center justify-between">
          <h3 className="text-lg font-semibold">Invite team member</h3>
          <button onClick={onClose} className="rounded-lg p-1 text-white/60 hover:bg-white/10">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-3">
          <Field label="Full name">
            <input
              value={full_name}
              onChange={(e) => setName(e.target.value)}
              className={inputCls}
              placeholder="Ravi Iyer"
            />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Role">
              <input
                value={role}
                onChange={(e) => setRole(e.target.value)}
                className={inputCls}
                placeholder="Lead Photographer"
              />
            </Field>
            <Field label="City">
              <input
                value={city}
                onChange={(e) => setCity(e.target.value)}
                className={inputCls}
                placeholder="Chennai"
              />
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Email">
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                onBlur={() => setTouched((t) => ({ ...t, email: true }))}
                aria-invalid={touched.email && !!emailErr}
                className={`${inputCls} ${touched.email && emailErr ? "border-rose-500/60" : ""}`}
                placeholder="name@studio.in"
              />
              {touched.email && emailErr && (
                <span role="alert" className="mt-1 block text-[11px] text-rose-400">
                  {emailErr}
                </span>
              )}
            </Field>
            <Field label="Phone">
              <input
                type="tel"
                inputMode="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                onBlur={() => setTouched((t) => ({ ...t, phone: true }))}
                aria-invalid={touched.phone && !!phoneErr}
                className={`${inputCls} ${touched.phone && phoneErr ? "border-rose-500/60" : ""}`}
                placeholder="+91…"
              />
              {touched.phone && phoneErr && (
                <span role="alert" className="mt-1 block text-[11px] text-rose-400">
                  {phoneErr}
                </span>
              )}
            </Field>
          </div>
          {showSalary && (
            <Field label="Base salary (₹ / month)">
              <input
                value={base}
                onChange={(e) => setBase(e.target.value.replace(/[^\d]/g, ""))}
                className={inputCls}
                placeholder="0"
              />
            </Field>
          )}
          <Field label="Accent">
            <div className="flex flex-wrap gap-2">
              {TINTS.map((t) => (
                <button
                  key={t}
                  onClick={() => setTint(t)}
                  className={`h-7 w-10 rounded-lg bg-gradient-to-br ${t} ${tint === t ? "ring-2 ring-white" : ""}`}
                />
              ))}
            </div>
          </Field>
        </div>

        <div className="mt-6 flex justify-end gap-2">
          <button
            onClick={onClose}
            className="rounded-xl border border-[var(--op-line-strong)] px-4 py-2 text-xs text-white/70"
          >
            Cancel
          </button>
          <button
            onClick={submit}
            disabled={saving || !full_name.trim()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-white px-4 py-2 text-xs font-medium text-black disabled:opacity-50"
          >
            {saving ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Plus className="h-3.5 w-3.5" />
            )}
            Add member
          </button>
        </div>
      </A11yDialog>
    </div>
  );
}

const inputCls =
  "w-full rounded-xl border border-[var(--op-line-strong)] bg-white/5 px-3 py-2 text-sm text-white placeholder:text-white/30 focus:border-white/30 focus:outline-none";

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <div className="mb-1 text-[11px] uppercase tracking-widest text-white/40">{label}</div>
      {children}
    </label>
  );
}
