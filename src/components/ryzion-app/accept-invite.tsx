import { motion } from "motion/react";
import { Lock, User, Phone, ArrowRight, Loader2, Sparkles } from "lucide-react";
import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { Route } from "@/routes/accept-invite";
import { useServerFn } from "@tanstack/react-start";
import { acceptEmployeeInvite } from "@/lib/auth.functions";

export function AcceptInvitePage() {
  const navigate = useNavigate();
  const search = Route.useSearch();
  const acceptInvite = useServerFn(acceptEmployeeInvite);

  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    if (!firstName || !lastName || !phone || !password || !confirmPassword) {
      return setError("All fields are required");
    }
    if (password.length < 8) {
      return setError("Password must be at least 8 characters");
    }
    if (password !== confirmPassword) {
      return setError("Passwords do not match");
    }

    setLoading(true);
    try {
      await acceptInvite({
        data: {
          token: search.token,
          firstName,
          lastName,
          phone,
          password,
        },
      });
      setLoading(false);
      setSuccess("Invitation accepted successfully! Redirecting you to login...");
      setTimeout(() => navigate({ to: "/login" }), 3000);
    } catch (err: any) {
      setLoading(false);
      setError(err?.message || "Failed to accept invitation. Please check your link.");
    }
  }

  if (!search.token) {
    return (
      <div className="min-h-screen bg-[#0a0a0b] flex items-center justify-center p-6 text-center text-white/90 antialiased">
        <div className="max-w-md rounded-2xl border border-white/10 bg-white/[0.03] p-8 backdrop-blur-xl">
          <h2 className="text-xl font-bold text-red-400">Invalid Link</h2>
          <p className="mt-3 text-sm text-white/50">
            This invitation link is invalid or expired. Please request a new invite from your studio
            owner.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#0a0a0b] text-white/90 antialiased selection:bg-[#5B7FFF]/30 py-12">
      <div className="pointer-events-none fixed inset-0">
        <div className="absolute -top-40 left-1/3 h-[600px] w-[600px] rounded-full bg-[radial-gradient(closest-side,rgba(91,127,255,0.18),transparent)]" />
        <div className="absolute inset-0 bg-[linear-gradient(rgba(255,255,255,0.02)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,0.02)_1px,transparent_1px)] bg-[size:60px_60px]" />
      </div>

      <div className="relative flex min-h-screen items-center justify-center p-6">
        <motion.form
          onSubmit={handleSubmit}
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5 }}
          className="w-full max-w-md rounded-3xl border border-white/10 bg-white/[0.04] p-8 backdrop-blur-2xl"
        >
          <div className="mb-6 flex items-center gap-2 text-sm">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-white text-[13px] font-semibold text-black">
              R
            </span>
            <span className="font-medium">Ryzion</span>
            <span className="text-white/40">· Event OS</span>
          </div>

          <div className="mb-4 inline-flex items-center gap-2 text-[11px] uppercase tracking-widest text-white/40">
            <Sparkles className="h-3 w-3 text-[#5B7FFF]" /> Join Workspace
          </div>
          <h2 className="text-3xl font-semibold tracking-tight">Accept Invitation</h2>
          <p className="mt-2 text-sm text-white/50">
            Complete your profile details to join the team.
          </p>

          <div className="mt-6 space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <label className="block">
                <span className="text-[11px] text-white/50">First Name</span>
                <div className="mt-1 flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.02] px-3 py-2.5 focus-within:border-[#5B7FFF]/50">
                  <User className="h-4 w-4 text-white/40" />
                  <input
                    value={firstName}
                    onChange={(e) => setFirstName(e.target.value)}
                    placeholder="Jane"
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
                    placeholder="Smith"
                    className="flex-1 bg-transparent text-sm outline-none placeholder:text-white/30"
                  />
                </div>
              </label>
            </div>

            <label className="block">
              <span className="text-[11px] text-white/50">Phone Number</span>
              <div className="mt-1 flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.02] px-3 py-2.5 focus-within:border-[#5B7FFF]/50">
                <Phone className="h-4 w-4 text-white/40" />
                <input
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="9876543210"
                  className="flex-1 bg-transparent text-sm outline-none placeholder:text-white/30"
                />
              </div>
            </label>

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

          {error && (
            <div className="mt-4 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-[12px] text-red-300">
              {error}
            </div>
          )}
          {success && (
            <div className="mt-4 rounded-lg border border-emerald-400/30 bg-emerald-400/10 px-3 py-2 text-[12px] text-emerald-200">
              {success}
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
                Join workspace <ArrowRight className="h-4 w-4" />
              </>
            )}
          </button>
        </motion.form>
      </div>
    </div>
  );
}
