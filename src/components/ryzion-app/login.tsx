import { motion, AnimatePresence } from "motion/react";
import {
  Mail,
  Lock,
  ArrowRight,
  Sparkles,
  ShieldCheck,
  Loader2,
  Phone,
  KeyRound,
  Eye,
  EyeOff,
} from "lucide-react";
import { useState, useEffect } from "react";
import { useNavigate, Link } from "@tanstack/react-router";
import { RyzionLogo } from "@/components/brand/logo";
import { isGoogleAuthEnabled } from "@/lib/env";
import { GoogleSignInButton, GOOGLE_NO_ACCOUNT_KEY } from "./google-sign-in-button";
import type { User as SupabaseUser } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { preflightAuthRateLimit } from "@/lib/rate-limit.functions";
import { performRoleBasedRedirect, getDomainUrl } from "../../lib/domain";
import { authErrorMessage } from "@/lib/auth-error";
import { useServerFn } from "@tanstack/react-start";
import { resolveGoogleLogin } from "@/lib/auth.functions";

const COUNTRIES = [
  { code: "IN", dialCode: "+91", name: "India" },
  { code: "US", dialCode: "+1", name: "United States" },
  { code: "GB", dialCode: "+44", name: "United Kingdom" },
];

export function LoginPage() {
  const navigate = useNavigate();
  const checkGoogleLogin = useServerFn(resolveGoogleLogin);

  // Auth Modes: 'password' | 'phone' | 'forgot'
  const [mode, setMode] = useState<"password" | "phone" | "forgot">("password");

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);

  // Phone Authentication states
  const [countryIdx, setCountryIdx] = useState(0);
  const [phoneNum, setPhoneNum] = useState("");
  const [otpToken, setOtpToken] = useState("");
  const [otpSent, setOtpSent] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [attempts, setAttempts] = useState(0);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const selectedCountry = COUNTRIES[countryIdx] || COUNTRIES[0];

  // Cooldown countdown timer for OTP resend
  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  // Google sign in (ID-token flow — see GoogleSignInButton). The session already exists by
  // the time this runs; route exactly like a password sign in.
  async function onGoogleSignedIn(user: SupabaseUser) {
    setError(null);

    // No Ryzion OS account behind this Google address: Google just created a bare one, and
    // the login page asks no consent. Sign out and send them to /signup, which does.
    let hasAccount = false;
    try {
      ({ hasAccount } = await checkGoogleLogin());
    } catch {
      await supabase.auth.signOut({ scope: "local" });
      setError("We couldn't check your account. Please try again.");
      return;
    }
    if (!hasAccount) {
      await supabase.auth.signOut({ scope: "local" });
      try {
        window.sessionStorage.setItem(GOOGLE_NO_ACCOUNT_KEY, "1");
      } catch {
        /* the notice is a nicety; the redirect still happens */
      }
      navigate({ to: "/signup" });
      return;
    }

    if (typeof window !== "undefined") {
      window.localStorage.removeItem("ryzion.impersonating_user");
      window.dispatchEvent(new Event("ryzion:impersonation_changed"));
    }
    await performRoleBasedRedirect(user.id, navigate);
  }

  // Email + Password sign in
  async function signIn(e?: React.FormEvent) {
    e?.preventDefault();
    setError(null);
    if (!email.trim() || !password) {
      setError("Enter your email and password.");
      return;
    }
    setLoading(true);

    // Everything runs inside try/finally so the button always comes back.
    // preflightAuthRateLimit is a server function and THROWS on failure rather
    // than returning an error, so a transient server or network fault used to
    // escape this handler with `loading` still true: the submit button stayed
    // disabled and empty, no message was shown, and the only way out was a page
    // reload. signInWithPassword returns its error instead of throwing, which is
    // why a plain wrong password always recovered correctly and hid this.
    try {
      const gate = await preflightAuthRateLimit({ data: { action: "login", email } });
      if (!gate.allowed) {
        return setError(gate.message ?? "Too many attempts.");
      }

      const { error: signErr } = await supabase.auth.signInWithPassword({
        email,
        password,
      });

      if (signErr) return setError(signErr.message);

      if (typeof window !== "undefined") {
        window.localStorage.removeItem("ryzion.impersonating_user");
        window.dispatchEvent(new Event("ryzion:impersonation_changed"));
      }

      const { data: userDetails } = await supabase.auth.getUser();
      if (userDetails.user) {
        await performRoleBasedRedirect(userDetails.user.id, navigate);
      } else {
        navigate({ to: "/app" });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Sign in failed. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  // Initiate Phone OTP login
  async function sendOtp(e?: React.FormEvent) {
    e?.preventDefault();
    setError(null);
    setNotice(null);

    if (!phoneNum) return setError("Enter your phone number first.");
    if (attempts >= 5) return setError("Maximum OTP requests exceeded. Try again later.");

    setLoading(true);
    const fullPhone = `${selectedCountry.dialCode}${phoneNum.replace(/\s+/g, "")}`;

    const { error: otpErr } = await supabase.auth.signInWithOtp({
      phone: fullPhone,
    });

    setLoading(false);
    if (otpErr) return setError(otpErr.message);

    setOtpSent(true);
    setAttempts((a) => a + 1);
    setCooldown(60); // 60 seconds cooldown
    setNotice(`Verification code sent to ${fullPhone}.`);
  }

  // Verify Phone OTP
  async function verifyOtp(e?: React.FormEvent) {
    e?.preventDefault();
    setError(null);
    setNotice(null);

    if (!otpToken) return setError("Enter the verification code.");

    setLoading(true);
    const fullPhone = `${selectedCountry.dialCode}${phoneNum.replace(/\s+/g, "")}`;

    const { error: verifyErr } = await supabase.auth.verifyOtp({
      phone: fullPhone,
      token: otpToken,
      type: "sms",
    });

    setLoading(false);
    if (verifyErr) return setError(verifyErr.message);
    const { data: userDetails } = await supabase.auth.getUser();
    if (userDetails.user) {
      await performRoleBasedRedirect(userDetails.user.id, navigate);
    } else {
      navigate({ to: "/app" });
    }
  }

  // Forgot password flow
  async function sendReset(e?: React.FormEvent) {
    e?.preventDefault();
    setError(null);
    setNotice(null);
    if (!email) return setError("Enter your email first.");

    setLoading(true);
    // Same guard as signIn(): preflightAuthRateLimit is a server function and
    // throws rather than returning an error, so without try/finally a transient
    // fault left this button disabled with no message. Note that the standalone
    // /forgot-password route already had this guard — only this in-page handler
    // was missing it.
    try {
      const gate = await preflightAuthRateLimit({ data: { action: "forgot", email } });
      if (!gate.allowed) {
        return setError(gate.message ?? "Too many requests.");
      }

      const { error: resetErr } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: `${window.location.origin}/reset-password`,
      });

      if (resetErr) return setError(authErrorMessage(resetErr));
      setNotice("Check your inbox for a password reset link. It expires in 1 hour.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send the reset link.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#0a0a0b] text-white/90 antialiased selection:bg-[#4A5BE0]/30">
      {/* Background patterns */}
      <div className="pointer-events-none fixed inset-0">
        <div className="absolute -top-40 left-1/3 h-[600px] w-[600px] rounded-full bg-[radial-gradient(closest-side,rgba(74,91,224,0.22),transparent)]" />
        <div className="absolute bottom-0 right-0 h-[500px] w-[500px] rounded-full bg-[radial-gradient(closest-side,rgba(127,69,218,0.18),transparent)]" />
        <div className="absolute inset-0 bg-[linear-gradient(rgba(255,255,255,0.03)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,0.03)_1px,transparent_1px)] bg-[size:60px_60px]" />
      </div>

      <div className="relative flex min-h-screen items-center justify-center p-6 lg:p-12">
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5 }}
          className="w-full max-w-md rounded-3xl border border-white/10 bg-white/[0.04] p-8 backdrop-blur-2xl"
        >
          {/* Brand header */}
          <div className="mb-6 flex items-center justify-between text-sm">
            <RyzionLogo size={34} tone="dark" className="text-white" />
            <Link to="/" className="text-xs text-white/50 hover:text-white transition">
              ← Go home
            </Link>
          </div>

          <div className="mb-4 inline-flex items-center gap-2 text-[11px] uppercase tracking-widest text-white/40">
            <Sparkles className="h-3 w-3 text-[#737FEA]" /> {mode === "password" && "Welcome back"}
            {mode === "phone" && "OTP Sign In"}
            {mode === "forgot" && "Reset Password"}
          </div>

          <h2 className="text-3xl font-semibold tracking-tight">
            {mode === "password" && "Sign in to Ryzion OS"}
            {mode === "phone" && "Login with Phone"}
            {mode === "forgot" && "Forgot your password?"}
          </h2>

          <p className="mt-2 text-sm text-white/50">
            {mode === "password" &&
              (isGoogleAuthEnabled()
                ? "Use your work email and password, or sign in via Google."
                : "Use your work email and password.")}
            {mode === "phone" &&
              "Enter your registered mobile number to receive a secure OTP code."}
            {mode === "forgot" &&
              "Enter your registered email and we'll send you a link to reset password."}
          </p>

          {/* Render Active Sign In Forms */}
          {mode === "password" && (
            <form onSubmit={signIn} className="mt-6 space-y-3">
              <label className="block">
                <span className="text-[11px] text-white/50">Email</span>
                <div className="mt-1 flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.02] px-3 py-2.5 focus-within:border-[#4A5BE0]/50">
                  <Mail className="h-4 w-4 text-white/40" />
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@studio.com"
                    autoComplete="email"
                    className="flex-1 bg-transparent text-sm outline-none placeholder:text-white/30"
                  />
                </div>
              </label>

              <label className="block">
                <span className="text-[11px] text-white/50">Password</span>
                <div className="mt-1 flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.02] px-3 py-2.5 focus-within:border-[#4A5BE0]/50">
                  <Lock className="h-4 w-4 text-white/40" />
                  <input
                    type={showPassword ? "text" : "password"}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    autoComplete="current-password"
                    className="flex-1 bg-transparent text-sm outline-none placeholder:text-white/30"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    aria-pressed={showPassword}
                    className="text-white/40 hover:text-white transition"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </label>

              <div className="flex items-center justify-between pt-1 select-none">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={rememberMe}
                    onChange={(e) => setRememberMe(e.target.checked)}
                    className="rounded border-white/10 bg-white/5 text-[#737FEA]"
                  />
                  <span className="text-xs text-white/40">Remember me</span>
                </label>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-white py-2.5 text-sm font-medium text-black transition hover:bg-white/90 disabled:opacity-60"
              >
                {loading ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <>
                    Sign in <ArrowRight className="h-4 w-4" />
                  </>
                )}
              </button>
            </form>
          )}

          {mode === "phone" && (
            <div className="mt-6 space-y-4">
              {!otpSent ? (
                <form onSubmit={sendOtp} className="space-y-3">
                  <div className="grid grid-cols-12 gap-3">
                    <label className="col-span-5 block">
                      <span className="text-[11px] text-white/50">Code</span>
                      <div className="mt-1 rounded-xl border border-white/10 bg-white/[0.02] px-2 py-1.5">
                        <select
                          value={countryIdx}
                          onChange={(e) => setCountryIdx(Number(e.target.value))}
                          className="w-full bg-transparent text-sm text-white/80 outline-none p-1.5"
                        >
                          {COUNTRIES.map((c, i) => (
                            <option key={c.code} value={i} className="bg-[#141416]">
                              {c.code} ({c.dialCode})
                            </option>
                          ))}
                        </select>
                      </div>
                    </label>

                    <label className="col-span-7 block">
                      <span className="text-[11px] text-white/50">Phone Number</span>
                      <div className="mt-1 flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.02] px-3 py-2.5 focus-within:border-[#4A5BE0]/50">
                        <Phone className="h-4 w-4 text-white/40" />
                        <input
                          type="tel"
                          value={phoneNum}
                          onChange={(e) => setPhoneNum(e.target.value)}
                          placeholder="9876543210"
                          className="flex-1 bg-transparent text-sm outline-none placeholder:text-white/30"
                        />
                      </div>
                    </label>
                  </div>

                  <button
                    type="submit"
                    disabled={loading || cooldown > 0}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-white py-2.5 text-sm font-medium text-black transition hover:bg-white/90 disabled:opacity-60"
                  >
                    {loading ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : cooldown > 0 ? (
                      `Resend in ${cooldown}s`
                    ) : (
                      <>
                        Send code <ArrowRight className="h-4 w-4" />
                      </>
                    )}
                  </button>
                </form>
              ) : (
                <form onSubmit={verifyOtp} className="space-y-3">
                  <label className="block">
                    <span className="text-[11px] text-white/50">Verification Code</span>
                    <div className="mt-1 flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.02] px-3 py-2.5 focus-within:border-[#4A5BE0]/50">
                      <KeyRound className="h-4 w-4 text-white/40" />
                      <input
                        type="text"
                        value={otpToken}
                        onChange={(e) => setOtpToken(e.target.value)}
                        placeholder="123456"
                        className="flex-1 bg-transparent text-sm outline-none placeholder:text-white/30 tracking-widest text-center"
                      />
                    </div>
                  </label>

                  <div className="flex items-center justify-between text-xs">
                    <button
                      type="button"
                      onClick={sendOtp}
                      disabled={cooldown > 0}
                      className="text-[#737FEA] hover:underline disabled:opacity-50"
                    >
                      Resend code {cooldown > 0 ? `(${cooldown}s)` : ""}
                    </button>
                    <button
                      type="button"
                      onClick={() => setOtpSent(false)}
                      className="text-white/50 hover:text-white"
                    >
                      Change number
                    </button>
                  </div>

                  <button
                    type="submit"
                    disabled={loading}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-white py-2.5 text-sm font-medium text-black transition hover:bg-white/90 disabled:opacity-60"
                  >
                    {loading ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <>
                        Verify & Login <ArrowRight className="h-4 w-4" />
                      </>
                    )}
                  </button>
                </form>
              )}
            </div>
          )}

          {mode === "forgot" && (
            <form onSubmit={sendReset} className="mt-6 space-y-3">
              <label className="block">
                <span className="text-[11px] text-white/50">Email Address</span>
                <div className="mt-1 flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.02] px-3 py-2.5 focus-within:border-[#4A5BE0]/50">
                  <Mail className="h-4 w-4 text-white/40" />
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@studio.com"
                    className="flex-1 bg-transparent text-sm outline-none placeholder:text-white/30"
                  />
                </div>
              </label>

              <button
                type="submit"
                disabled={loading}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-white py-2.5 text-sm font-medium text-black transition hover:bg-white/90 disabled:opacity-60"
              >
                {loading ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <>
                    Send reset link <ArrowRight className="h-4 w-4" />
                  </>
                )}
              </button>
            </form>
          )}

          {/* Notification Messages */}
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

          {/* Google Sign In (only for normal password/phone signin, not forgot).
              Gated on VITE_ENABLE_GOOGLE_AUTH — see isGoogleAuthEnabled(). */}
          {mode !== "forgot" && isGoogleAuthEnabled() && (
            <>
              <div className="relative my-6 flex items-center justify-center">
                <span className="absolute inset-x-0 h-px bg-white/10" />
                <span className="relative bg-[#0d0d0f] px-3 text-xs uppercase tracking-widest text-white/30">
                  Or sign in with
                </span>
              </div>

              <GoogleSignInButton
                text="signin_with"
                oneTap
                onSignedIn={onGoogleSignedIn}
                onError={setError}
                onBusyChange={setLoading}
              />
            </>
          )}

          {/* Mode Switchers & Actions Footer */}
          <div className="mt-6 space-y-3 border-t border-white/5 pt-4 text-xs">
            <div className="flex items-center justify-between">
              {mode === "password" && (
                <>
                  {/* Phone OTP login is not built yet — hidden until it is. Re-enable by
                      uncommenting this button (the "phone" mode UI below is still wired).
                  <button
                    type="button"
                    onClick={() => setMode("phone")}
                    className="text-[#737FEA] hover:underline"
                  >
                    Login with Phone OTP
                  </button>
                  */}
                  <Link to="/forgot-password" className="ml-auto text-white/50 hover:text-white">
                    Forgot password?
                  </Link>
                </>
              )}

              {mode === "phone" && (
                <>
                  <button
                    type="button"
                    onClick={() => setMode("password")}
                    className="text-[#737FEA] hover:underline"
                  >
                    Sign in with Email & Password
                  </button>
                  <span className="text-white/30">·</span>
                </>
              )}

              {mode === "forgot" && (
                <>
                  <button
                    type="button"
                    onClick={() => setMode("password")}
                    className="text-[#737FEA] hover:underline"
                  >
                    Back to sign in
                  </button>
                  <span className="text-white/30">·</span>
                </>
              )}
            </div>

            <div className="flex items-center justify-between text-white/40 pt-1">
              <div>
                Don't have an account?{" "}
                <Link to="/signup" className="text-white hover:underline">
                  Sign up
                </Link>
              </div>
              <div className="flex items-center gap-1.5">
                <ShieldCheck className="h-3.5 w-3.5" /> Secure SSL
              </div>
            </div>
          </div>
        </motion.div>
      </div>
    </div>
  );
}
