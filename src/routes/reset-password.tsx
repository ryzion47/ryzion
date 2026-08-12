import { useEffect, useState } from "react";
import { createFileRoute, useNavigate, redirect } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { preflightAuthRateLimit } from "@/lib/rate-limit.functions";
import {
  performRoleBasedRedirect,
  getHostname,
  detectDomainContext,
  getDomainUrl,
  shouldUseSubdomains,
} from "../lib/domain";

export const Route = createFileRoute("/reset-password")({
  beforeLoad: ({ context }) => {
    const host = getHostname(context?.host);
    const domainContext = detectDomainContext(host);

    if (shouldUseSubdomains(host) && domainContext !== "login") {
      const loginUrl = getDomainUrl("login", host);
      throw redirect({ href: `${loginUrl}/reset-password` });
    }
  },
  head: () => ({
    meta: [{ title: "Reset password — Ryzion OS" }, { name: "robots", content: "noindex" }],
  }),
  component: ResetPasswordPage,
});

function ResetPasswordPage() {
  const navigate = useNavigate();
  const [ready, setReady] = useState(false);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [ok, setOk] = useState(false);

  // The Supabase recovery flow lands here with `type=recovery` in the hash and
  // a temporary session already established by the client SDK. Wait until we
  // can confirm a session before showing the form, otherwise updateUser fails.
  useEffect(() => {
    let active = true;
    (async () => {
      const { data } = await supabase.auth.getSession();
      if (active) setReady(!!data.session);
    })();
    const { data: sub } = supabase.auth.onAuthStateChange((event) => {
      if (event === "PASSWORD_RECOVERY" || event === "SIGNED_IN") setReady(true);
    });
    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr(null);
    if (password.length < 8) return setErr("Password must be at least 8 characters.");
    if (password !== confirm) return setErr("Passwords do not match.");
    setBusy(true);
    // preflightAuthRateLimit is a server function and throws rather than
    // returning an error. Without try/finally a transient fault left this form
    // permanently busy with no message — and this is the screen a user reaches
    // from a reset email, so the only recovery was to request a new link.
    try {
      const gate = await preflightAuthRateLimit({ data: { action: "reset" } });
      if (!gate.allowed) {
        return setErr(gate.message ?? "Too many attempts.");
      }
      const { error } = await supabase.auth.updateUser({ password });
      if (error) return setErr(error.message);
      setOk(true);
      const { data: userDetails } = await supabase.auth.getUser();
      setTimeout(async () => {
        if (userDetails.user) {
          await performRoleBasedRedirect(userDetails.user.id, navigate);
        } else {
          navigate({ to: "/app" });
        }
      }, 1200);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Could not update your password.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="min-h-screen bg-[#0a0a0f] text-white flex items-center justify-center px-4">
      <div className="w-full max-w-sm rounded-2xl border border-white/10 bg-white/[0.03] p-6 backdrop-blur-xl">
        <h1 className="text-lg font-semibold tracking-tight">Set a new password</h1>
        <p className="mt-1 text-[12.5px] text-white/60">
          Choose a strong password of at least 8 characters.
        </p>

        {!ready ? (
          <p className="mt-6 text-[13px] text-white/70">
            Preparing recovery session… If this doesn't finish in a few seconds, click the reset
            link in your email again.
          </p>
        ) : ok ? (
          <p className="mt-6 text-[13px] text-emerald-300">Password updated. Redirecting…</p>
        ) : (
          <form onSubmit={submit} className="mt-5 space-y-3">
            <input
              type="password"
              autoComplete="new-password"
              placeholder="New password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full rounded-lg border border-white/10 bg-black/40 px-3 py-2 text-[13px] outline-none focus:border-white/25"
              required
            />
            <input
              type="password"
              autoComplete="new-password"
              placeholder="Confirm password"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              className="w-full rounded-lg border border-white/10 bg-black/40 px-3 py-2 text-[13px] outline-none focus:border-white/25"
              required
            />
            {err && <p className="text-[12px] text-rose-300">{err}</p>}
            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-lg bg-white text-black text-[13px] font-medium py-2 disabled:opacity-50"
            >
              {busy ? "Updating…" : "Update password"}
            </button>
          </form>
        )}
      </div>
    </main>
  );
}
