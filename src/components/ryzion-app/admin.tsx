import { useEffect, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Layout } from "./shell";
import { ShieldAlert, Users, Trash2, KeyRound, Loader2, AlertCircle, RefreshCw } from "lucide-react";
import { adminGetDashboardData, revokeSession } from "@/lib/auth.functions";

export function AdminPanel() {
  const queryClient = useQueryClient();
  const getAdminData = useServerFn(adminGetDashboardData);
  const revokeUserSession = useServerFn(revokeSession);

  const { data, isLoading, error, refetch, isFetching } = useQuery({
    queryKey: ["superadmin-dashboard"],
    queryFn: () => getAdminData(),
  });

  const revokeMut = useMutation({
    mutationFn: (sid: string) => revokeUserSession({ data: { sessionId: sid } }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["superadmin-dashboard"] });
    },
  });

  if (isLoading) {
    return (
      <Layout activePath="/app/admin" breadcrumb={["Super Admin", "Overview"]}>
        <div className="min-h-[50vh] grid place-items-center">
          <Loader2 className="h-6 w-6 animate-spin opacity-50" />
        </div>
      </Layout>
    );
  }

  if (error) {
    return (
      <Layout activePath="/app/admin" breadcrumb={["Super Admin", "Overview"]}>
        <div className="mx-auto max-w-lg mt-12 rounded-2xl border border-red-500/20 bg-red-500/10 p-6 text-center">
          <AlertCircle className="h-8 w-8 text-red-400 mx-auto" />
          <h2 className="mt-3 text-lg font-semibold text-red-300">Access Denied</h2>
          <p className="mt-2 text-sm text-red-300/70">
            {error?.message || "You must be a Platform Super Admin to view this console."}
          </p>
        </div>
      </Layout>
    );
  }

  const { activeSessions = [], recentAudits = [], totalUsersCount = 0 } = data || {};

  return (
    <Layout activePath="/app/admin" breadcrumb={["Super Admin", "Console"]}>
      <div className="mx-auto max-w-7xl pt-8 space-y-6">
        {/* Header */}
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-3xl font-bold tracking-tight">Super Admin Console</h1>
            <p className="mt-1 text-sm text-white/50">
              Manage locked accounts, active user sessions, and inspect system audit logs.
            </p>
          </div>
          <button
            onClick={() => refetch()}
            disabled={isFetching}
            className="flex items-center gap-1.5 rounded-lg border border-white/10 px-3 py-1.5 hover:bg-white/5 transition text-xs disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isFetching ? "animate-spin" : ""}`} />
            Refresh
          </button>
        </div>

        {/* Stats Row */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-5">
            <div className="text-xs uppercase tracking-wider text-white/40 flex items-center gap-1.5">
              <Users className="h-4 w-4" /> Total Users
            </div>
            <div className="mt-2 text-3xl font-bold">{totalUsersCount}</div>
          </div>
          <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-5">
            <div className="text-xs uppercase tracking-wider text-white/40 flex items-center gap-1.5">
              <KeyRound className="h-4 w-4" /> Active Sessions
            </div>
            <div className="mt-2 text-3xl font-bold">{activeSessions.length}</div>
          </div>
          <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-5">
            <div className="text-xs uppercase tracking-wider text-white/40 flex items-center gap-1.5">
              <ShieldAlert className="h-4 w-4 text-amber-400" /> Locked Accounts
            </div>
            <div className="mt-2 text-3xl font-bold">0</div>
          </div>
        </div>

        <div className="grid gap-6 lg:grid-cols-2">
          {/* Active Sessions */}
          <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-6">
            <h2 className="text-lg font-semibold mb-4">Active Login Sessions</h2>
            {activeSessions.length === 0 ? (
              <p className="text-sm text-white/40 py-6 text-center">No active user sessions found.</p>
            ) : (
              <div className="space-y-3 max-h-[400px] overflow-y-auto pr-2">
                {activeSessions.map((s: any) => (
                  <div
                    key={s.id}
                    className="flex items-center justify-between rounded-xl border border-white/5 bg-white/[0.01] p-3 text-xs"
                  >
                    <div>
                      <div className="font-semibold text-white/90">
                        {s.browser} on {s.os} ({s.device_name || "Unknown Device"})
                      </div>
                      <div className="text-white/40 mt-0.5">
                        IP: {s.ip_address} · {s.location || "Unknown Location"}
                      </div>
                      <div className="text-white/30 text-[10px] mt-1">
                        Active: {new Date(s.last_activity).toLocaleString()}
                      </div>
                    </div>
                    <button
                      onClick={() => revokeMut.mutate(s.session_id)}
                      disabled={revokeMut.isPending}
                      className="rounded-lg p-2 text-red-400 hover:bg-red-500/10 transition"
                      title="Force Log Out (Revoke session)"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Audit Events */}
          <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-6">
            <h2 className="text-lg font-semibold mb-4">Recent Audit & Security Logs</h2>
            {recentAudits.length === 0 ? (
              <p className="text-sm text-white/40 py-6 text-center">No audit logs available.</p>
            ) : (
              <div className="space-y-3 max-h-[400px] overflow-y-auto pr-2">
                {recentAudits.map((a: any) => (
                  <div
                    key={a.id}
                    className="rounded-xl border border-white/5 bg-white/[0.01] p-3 text-xs space-y-1"
                  >
                    <div className="flex items-center justify-between font-semibold">
                      <span className="text-[#8FA7FF]">{a.event_type}</span>
                      <span className="text-white/30 text-[10px]">
                        {new Date(a.created_at).toLocaleTimeString()}
                      </span>
                    </div>
                    <div className="text-white/60">
                      IP: {a.ip_address} · OS: {a.user_agent ? a.user_agent.slice(0, 40) + "..." : "Unknown"}
                    </div>
                    {a.details && Object.keys(a.details).length > 0 && (
                      <pre className="text-[10px] text-white/40 bg-black/35 rounded p-1.5 overflow-x-auto">
                        {JSON.stringify(a.details, null, 2)}
                      </pre>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </Layout>
  );
}
