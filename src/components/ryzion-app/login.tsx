import { motion } from "motion/react";
import { Mail, Lock, ArrowRight, Sparkles, ShieldCheck, Loader2 } from "lucide-react";
import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { preflightAuthRateLimit } from "@/lib/rate-limit.functions";

export function LoginPage() {
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [mode, setMode] = useState<"signin" | "forgot">("signin");
  const [notice, setNotice] = useState<string | null>(null);

  async function signIn(e?: React.FormEvent) {
    e?.preventDefault();
    setError(null);
    setLoading(true);
    const gate = await preflightAuthRateLimit({ data: { action: "login", email } });
    if (!gate.allowed) { setLoading(false); return setError(gate.message ?? "Too many attempts."); }
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    setLoading(false);
    if (error) return setError(error.message);
    navigate({ to: "/app" });
  }

  async function sendReset(e?: React.FormEvent) {
    e?.preventDefault();
    setError(null); setNotice(null);
    if (!email) return setError("Enter your email first.");
    setLoading(true);
    const gate = await preflightAuthRateLimit({ data: { action: "forgot", email } });
    if (!gate.allowed) { setLoading(false); return setError(gate.message ?? "Too many requests."); }
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/reset-password`,
    });
    setLoading(false);
    if (error) return setError(error.message);
    setNotice("Check your inbox for a password reset link. It expires in 1 hour.");
  }



  return (
    <div className="min-h-screen bg-[#0a0a0b] text-white/90 antialiased selection:bg-[#5B7FFF]/30">
      <div className="pointer-events-none fixed inset-0">
        <div className="absolute -top-40 left-1/3 h-[600px] w-[600px] rounded-full bg-[radial-gradient(closest-side,rgba(91,127,255,0.22),transparent)]" />
        <div className="absolute bottom-0 right-0 h-[500px] w-[500px] rounded-full bg-[radial-gradient(closest-side,rgba(168,85,247,0.18),transparent)]" />
        <div className="absolute inset-0 bg-[linear-gradient(rgba(255,255,255,0.03)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,0.03)_1px,transparent_1px)] bg-[size:60px_60px]" />
      </div>

      <div className="relative flex min-h-screen items-center justify-center p-6 lg:p-12">
        <motion.form onSubmit={mode === "signin" ? signIn : sendReset} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5 }}
          className="w-full max-w-md rounded-3xl border border-white/10 bg-white/[0.04] p-8 backdrop-blur-2xl">
          <div className="mb-6 flex items-center gap-2 text-sm">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-white text-[13px] font-semibold text-black">R</span>
            <span className="font-medium">Ryzion</span>
            <span className="text-white/40">· Event OS</span>
          </div>
          <div className="mb-4 inline-flex items-center gap-2 text-[11px] uppercase tracking-widest text-white/40">
            <Sparkles className="h-3 w-3 text-[#5B7FFF]" /> {mode === "signin" ? "Welcome back" : "Reset password"}
          </div>
          <h2 className="text-3xl font-semibold tracking-tight">
            {mode === "signin" ? "Sign in to Ryzion" : "Forgot your password?"}
          </h2>
          <p className="mt-2 text-sm text-white/50">
            {mode === "signin"
              ? "Use your work email and password. Admins can invite new users from the console."
              : "Enter the email on your account and we'll send you a secure link to set a new password."}
          </p>

          <div className="mt-6 space-y-3">
            <label className="block">
              <span className="text-[11px] text-white/50">Email</span>
              <div className="mt-1 flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.02] px-3 py-2.5 focus-within:border-[#5B7FFF]/50">
                <Mail className="h-4 w-4 text-white/40" />
                <input value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@studio.com" autoComplete="email"
                  className="flex-1 bg-transparent text-sm outline-none placeholder:text-white/30" />
              </div>
            </label>
            {mode === "signin" && (
              <label className="block">
                <span className="text-[11px] text-white/50">Password</span>
                <div className="mt-1 flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.02] px-3 py-2.5 focus-within:border-[#5B7FFF]/50">
                  <Lock className="h-4 w-4 text-white/40" />
                  <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password"
                    className="flex-1 bg-transparent text-sm outline-none placeholder:text-white/30" />
                </div>
              </label>
            )}
          </div>

          {error && <div className="mt-4 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-[12px] text-red-300">{error}</div>}
          {notice && <div className="mt-4 rounded-lg border border-emerald-400/30 bg-emerald-400/10 px-3 py-2 text-[12px] text-emerald-200">{notice}</div>}

          <button type="submit" disabled={loading}
            className="mt-6 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-white py-2.5 text-sm font-medium text-black transition hover:bg-white/90 disabled:opacity-60">
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : mode === "signin" ? (<>Sign in <ArrowRight className="h-4 w-4" /></>) : (<>Send reset link <ArrowRight className="h-4 w-4" /></>)}
          </button>

          <div className="mt-4 flex items-center justify-between text-[12px]">
            <button type="button" onClick={() => { setMode(mode === "signin" ? "forgot" : "signin"); setError(null); setNotice(null); }}
              className="text-white/60 hover:text-white underline underline-offset-2">
              {mode === "signin" ? "Forgot password?" : "Back to sign in"}
            </button>
            <div className="flex items-center gap-1.5 text-white/30">
              <ShieldCheck className="h-3.5 w-3.5" /> Encrypted
            </div>
          </div>
        </motion.form>

      </div>
    </div>
  );
}
