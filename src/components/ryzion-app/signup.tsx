import { motion } from "motion/react";
import { Mail, Lock, User, Phone, ArrowRight, Loader2, Sparkles, ShieldCheck } from "lucide-react";
import { useState } from "react";
import { useNavigate, Link } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { useServerFn } from "@tanstack/react-start";
import { signUpUser } from "@/lib/auth.functions";
import { performRoleBasedRedirect, getDomainUrl } from "../../lib/domain";

export function SignUpPage() {
  const navigate = useNavigate();
  const registerUser = useServerFn(signUpUser);

  const searchParams = typeof window !== "undefined" ? new URLSearchParams(window.location.search) : new URLSearchParams();
  const selectedPlan = searchParams.get("plan");
  const billingPeriod = searchParams.get("billing") || "monthly";

  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [agreeTerms, setAgreeTerms] = useState(false);
  const [marketingOptIn, setMarketingOptIn] = useState(false);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function handleGoogleSignUp() {
    setError(null);
    const params = new URLSearchParams(window.location.search);
    const targetRedirect = params.get("redirectTo") || "";
    
    const callbackBase = `${window.location.origin}/auth/callback`;
    const finalRedirectUrl = targetRedirect 
      ? `${callbackBase}?redirectTo=${encodeURIComponent(targetRedirect)}`
      : callbackBase;

    const { error: googleErr } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: finalRedirectUrl,
      },
    });
    if (googleErr) setError(googleErr.message);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);

    // Validations
    if (!firstName || !lastName || !email || !password || !confirmPassword) {
      return setError("All fields are required");
    }
    if (password.length < 8) {
      return setError("Password must be at least 8 characters");
    }
    if (password !== confirmPassword) {
      return setError("Passwords do not match");
    }
    if (!agreeTerms) {
      return setError("You must agree to the Terms of Service & Privacy Policy");
    }

    setLoading(true);
    try {
      await registerUser({
        data: {
          firstName,
          lastName,
          email,
          country: "India",
          password,
        },
      });
      setLoading(false);
      setNotice("Account created successfully!");

      // Auto sign-in locally
      const { error: signInErr } = await supabase.auth.signInWithPassword({
        email,
        password,
      });

      if (signInErr) {
        setNotice("Account created! Please log in.");
        setTimeout(() => navigate({ to: "/login" }), 2000);
      } else {
        const { data: userDetails } = await supabase.auth.getUser();
        if (userDetails.user) {
          await performRoleBasedRedirect(userDetails.user.id, navigate);
        } else {
          navigate({ to: "/app" });
        }
      }
    } catch (err: any) {
      setLoading(false);
      setError(err?.message || "Failed to create account. Please try again.");
    }
  }

  return (
    <div className="min-h-screen bg-[#0a0a0b] text-white/90 antialiased selection:bg-[#5B7FFF]/30 py-12">
      {/* Background decoration */}
      <div className="pointer-events-none fixed inset-0">
        <div className="absolute -top-40 left-1/3 h-[600px] w-[600px] rounded-full bg-[radial-gradient(closest-side,rgba(91,127,255,0.18),transparent)]" />
        <div className="absolute bottom-0 right-0 h-[500px] w-[500px] rounded-full bg-[radial-gradient(closest-side,rgba(168,85,247,0.15),transparent)]" />
        <div className="absolute inset-0 bg-[linear-gradient(rgba(255,255,255,0.02)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,0.02)_1px,transparent_1px)] bg-[size:60px_60px]" />
      </div>

      <div className="relative flex min-h-screen items-center justify-center p-6">
        <motion.form
          onSubmit={handleSubmit}
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5 }}
          className="w-full max-w-xl rounded-3xl border border-white/10 bg-white/[0.04] p-8 backdrop-blur-2xl"
        >
          <div className="mb-6 flex items-center justify-between text-sm">
            <div className="flex items-center gap-2">
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-white text-[13px] font-semibold text-black">
                R
              </span>
              <span className="font-medium">Ryzion</span>
              <span className="text-white/40">· Event OS</span>
            </div>
            <Link to="/" className="text-xs text-white/50 hover:text-white transition">
              ← Go home
            </Link>
          </div>

          {selectedPlan && (
            <div className="mb-5 p-3.5 rounded-2xl bg-gradient-to-r from-purple-500/15 via-indigo-500/10 to-blue-500/15 border border-purple-500/30 flex items-center justify-between text-xs">
              <div className="flex items-center gap-2.5">
                <div className="p-1.5 rounded-xl bg-purple-500/20 text-purple-300">
                  <Sparkles className="h-4 w-4" />
                </div>
                <div>
                  <span className="font-bold text-white uppercase tracking-wider">{selectedPlan} PLAN SELECTED</span>
                  <p className="text-white/60 text-[11px] mt-0.5">
                    {billingPeriod === "yearly" ? "Billed Annually — 25% Off Founder Discount Applied" : "Monthly Subscription Tier"}
                  </p>
                </div>
              </div>
              <span className="px-2.5 py-1 rounded-full bg-emerald-500/20 text-emerald-300 font-bold text-[10px] uppercase border border-emerald-500/40">
                Active Offer
              </span>
            </div>
          )}

          <div className="mb-4 inline-flex items-center gap-2 text-[11px] uppercase tracking-widest text-white/40">
            <Sparkles className="h-3 w-3 text-[#5B7FFF]" /> Get Started
          </div>
          <h2 className="text-3xl font-semibold tracking-tight">Create your account</h2>
          <p className="mt-2 text-sm text-white/50">
            Join thousands of studios, couples, and wedding professionals on Ryzion.
          </p>

          {/* Social Sign Up */}
          <button
            type="button"
            onClick={handleGoogleSignUp}
            className="mt-6 flex w-full items-center justify-center gap-2.5 rounded-xl border border-white/10 bg-white/[0.02] py-2.5 text-sm font-medium hover:bg-white/[0.05] transition"
          >
            <svg className="h-4 w-4" viewBox="0 0 24 24">
              <path
                fill="currentColor"
                d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
              />
              <path
                fill="currentColor"
                d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
              />
              <path
                fill="currentColor"
                d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
              />
              <path
                fill="currentColor"
                d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
              />
            </svg>
            Sign up with Google
          </button>

          <div className="relative my-6 flex items-center justify-center">
            <span className="absolute inset-x-0 h-px bg-white/10" />
            <span className="relative bg-[#0d0d0f] px-3 text-xs uppercase tracking-widest text-white/30">
              Or email register
            </span>
          </div>

          <div className="space-y-4">
            {/* Name fields */}
            <div className="grid grid-cols-2 gap-4">
              <label className="block">
                <span className="text-[11px] text-white/50">First Name</span>
                <div className="mt-1 flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.02] px-3 py-2.5 focus-within:border-[#5B7FFF]/50">
                  <User className="h-4 w-4 text-white/40" />
                  <input
                    value={firstName}
                    onChange={(e) => setFirstName(e.target.value)}
                    placeholder="John"
                    className="flex-1 bg-transparent text-sm outline-none placeholder:text-white/30"
                  />
                </div>
              </label>
              <label className="block">
                <span className="text-[11px] text-white/50">Last Name</span>
                <div className="mt-1 flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.02] px-3 py-2.5 focus-within:border-[#5B7FFF]/50">
                  <User className="h-4 w-4 text-white/40" />
                  <input
                    value={lastName}
                    onChange={(e) => setLastName(e.target.value)}
                    placeholder="Doe"
                    className="flex-1 bg-transparent text-sm outline-none placeholder:text-white/30"
                  />
                </div>
              </label>
            </div>

            {/* Email */}
            <label className="block">
              <span className="text-[11px] text-white/50">Email Address</span>
              <div className="mt-1 flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.02] px-3 py-2.5 focus-within:border-[#5B7FFF]/50">
                <Mail className="h-4 w-4 text-white/40" />
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@domain.com"
                  className="flex-1 bg-transparent text-sm outline-none placeholder:text-white/30"
                />
              </div>
            </label>

            {/* Passwords */}
            <div className="grid grid-cols-2 gap-4">
              <label className="block">
                <span className="text-[11px] text-white/50">Password</span>
                <div className="mt-1 flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.02] px-3 py-2.5 focus-within:border-[#5B7FFF]/50">
                  <Lock className="h-4 w-4 text-white/40" />
                  <input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="flex-1 bg-transparent text-sm outline-none"
                  />
                </div>
              </label>
              <label className="block">
                <span className="text-[11px] text-white/50">Confirm Password</span>
                <div className="mt-1 flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.02] px-3 py-2.5 focus-within:border-[#5B7FFF]/50">
                  <Lock className="h-4 w-4 text-white/40" />
                  <input
                    type="password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    className="flex-1 bg-transparent text-sm outline-none"
                  />
                </div>
              </label>
            </div>

            {/* Checkboxes */}
            <div className="space-y-2 pt-2">
              <label className="flex items-start gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={agreeTerms}
                  onChange={(e) => setAgreeTerms(e.target.checked)}
                  className="mt-0.5 rounded border-white/10 bg-white/5 text-[#5B7FFF]"
                />
                <span className="text-xs text-white/50 leading-tight select-none">
                  I agree to the{" "}
                  <a href="/terms" className="text-white hover:underline">
                    Terms of Service
                  </a>{" "}
                  &{" "}
                  <a href="/privacy" className="text-white hover:underline">
                    Privacy Policy
                  </a>
                  .
                </span>
              </label>

              <label className="flex items-start gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={marketingOptIn}
                  onChange={(e) => setMarketingOptIn(e.target.checked)}
                  className="mt-0.5 rounded border-white/10 bg-white/5 text-[#5B7FFF]"
                />
                <span className="text-xs text-white/50 leading-tight select-none">
                  Receive product updates, tips, and promotional offers.
                </span>
              </label>
            </div>
          </div>

          {error && (
            <div className="mt-4 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-[12px] text-red-300">
              {error}
            </div>
          )}
          {notice && (
            <div className="mt-4 rounded-lg border border-emerald-400/30 bg-emerald-400/10 px-3 py-2 text-[12px] text-emerald-200">
              {notice}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="mt-6 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-white py-2.5 text-sm font-medium text-black transition hover:bg-white/90 disabled:opacity-60"
          >
            {loading ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <>
                Create account <ArrowRight className="h-4 w-4" />
              </>
            )}
          </button>

          <div className="mt-6 text-center text-xs text-white/40">
            Already have an account?{" "}
            <Link
              to="/login"
              className="text-white/60 hover:text-white underline underline-offset-2 font-medium"
            >
              Sign in
            </Link>
          </div>
        </motion.form>
      </div>
    </div>
  );
}
