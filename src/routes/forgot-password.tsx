import { useState } from "react";
import { createFileRoute, useNavigate, Link, redirect } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { preflightAuthRateLimit } from "@/lib/rate-limit.functions";
import { Mail, ArrowRight, Loader2, Sparkles, ShieldCheck } from "lucide-react";
import { motion } from "motion/react";
import { getHostname, detectDomainContext, getDomainUrl } from "../lib/domain";

export const Route = createFileRoute("/forgot-password")({
  beforeLoad: ({ context }) => {
    const host = getHostname(context?.host);
    const domainContext = detectDomainContext(host);
    const isLocal = host === "localhost" || host === "127.0.0.1" || host.includes("localhost");

    if (domainContext !== "login" && !isLocal && !host.endsWith(".vercel.app")) {
      const loginUrl = getDomainUrl("login");
      throw redirect({ href: `${loginUrl}/forgot-password` });
    }
  },
  head: () => ({
    meta: [
      { title: "Forgot password — Ryzion" },
      { name: "description", content: "Request a password reset link for your Ryzion account." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: ForgotPasswordPage,
});

function ForgotPasswordPage() {
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    if (!email) return setError("Enter your email first.");

    setLoading(true);
    try {
      const gate = await preflightAuthRateLimit({ data: { action: "forgot", email } });
      if (!gate.allowed) {
        setLoading(false);
        return setError(gate.message ?? "Too many requests.");
      }

      const { error: resetErr } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: `${window.location.origin}/reset-password`,
      });

      setLoading(false);
      if (resetErr) return setError(resetErr.message);
      setNotice("Check your inbox for a password reset link. It expires in 1 hour.");
    } catch (err: any) {
      setLoading(false);
      setError(err?.message ?? "An unexpected error occurred. Please try again.");
    }
  }

  return (
    <main className="min-h-screen bg-[#0a0a0b] text-white/90 flex items-center justify-center p-6 antialiased selection:bg-[#5B7FFF]/30">
      {/* Background patterns */}
      <div className="pointer-events-none fixed inset-0">
        <div className="absolute -top-40 left-1/3 h-[600px] w-[600px] rounded-full bg-[radial-gradient(closest-side,rgba(91,127,255,0.18),transparent)]" />
        <div className="absolute bottom-0 right-0 h-[500px] w-[500px] rounded-full bg-[radial-gradient(closest-side,rgba(168,85,247,0.15),transparent)]" />
        <div className="absolute inset-0 bg-[linear-gradient(rgba(255,255,255,0.02)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,0.02)_1px,transparent_1px)] bg-[size:60px_60px]" />
      </div>

      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5 }}
        className="relative w-full max-w-sm rounded-2xl border border-white/10 bg-white/[0.03] p-6 backdrop-blur-xl"
      >
        <div className="mb-4 inline-flex items-center gap-2 text-[11px] uppercase tracking-widest text-white/40">
          <Sparkles className="h-3 w-3 text-[#5B7FFF]" /> Reset Password
        </div>
        <h1 className="text-xl font-semibold tracking-tight">Forgot password?</h1>
        <p className="mt-1.5 text-xs text-white/50 leading-relaxed">
          Enter your registered email and we'll send you a link to reset your password.
        </p>

        {notice ? (
          <div className="mt-6 space-y-4">
            <div className="rounded-lg border border-emerald-400/30 bg-emerald-400/10 px-3 py-2 text-[12px] text-emerald-200">
              {notice}
            </div>
            <Link
              to="/login"
              className="inline-flex w-full items-center justify-center rounded-xl bg-white py-2.5 text-xs font-medium text-black transition hover:bg-white/90"
            >
              Back to sign in
            </Link>
          </div>
        ) : (
          <form onSubmit={submit} className="mt-5 space-y-4">
            <label className="block">
              <span className="text-[11px] text-white/50">Email Address</span>
              <div className="mt-1 flex items-center gap-2 rounded-xl border border-white/10 bg-black/40 px-3 py-2 focus-within:border-[#5B7FFF]/50">
                <Mail className="h-3.5 w-3.5 text-white/40" />
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@studio.com"
                  className="flex-1 bg-transparent text-xs outline-none placeholder:text-white/30"
                  required
                />
              </div>
            </label>

            {error && (
              <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-[12px] text-red-300">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-white py-2.5 text-xs font-medium text-black transition hover:bg-white/90 disabled:opacity-60"
            >
              {loading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <>
                  Send reset link <ArrowRight className="h-3.5 w-3.5" />
                </>
              )}
            </button>

            <div className="flex items-center justify-between border-t border-white/5 pt-4 text-xs">
              <Link to="/login" className="text-[#5B7FFF] hover:underline">
                Back to sign in
              </Link>
              <div className="flex items-center gap-1.5 text-white/40">
                <ShieldCheck className="h-3.5 w-3.5" /> Secure SSL
              </div>
            </div>
          </form>
        )}
      </motion.div>
    </main>
  );
}
