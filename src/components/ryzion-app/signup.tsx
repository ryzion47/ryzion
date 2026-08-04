import { motion } from "motion/react";
import { Sparkles, ShieldCheck } from "lucide-react";
import { Link } from "@tanstack/react-router";

export function SignUpPage() {
  const searchParams = typeof window !== "undefined" ? new URLSearchParams(window.location.search) : new URLSearchParams();
  const selectedPlan = searchParams.get("plan");
  const isInvitation = searchParams.get("type") === "invitation";

  return (
    <div className="min-h-screen bg-[#0a0a0b] text-white/90 antialiased selection:bg-[#5B7FFF]/30 py-12">
      {/* Background decoration */}
      <div className="pointer-events-none fixed inset-0">
        <div className="absolute -top-40 left-1/3 h-[600px] w-[600px] rounded-full bg-[radial-gradient(closest-side,rgba(91,127,255,0.18),transparent)]" />
        <div className="absolute bottom-0 right-0 h-[500px] w-[500px] rounded-full bg-[radial-gradient(closest-side,rgba(168,85,247,0.15),transparent)]" />
        <div className="absolute inset-0 bg-[linear-gradient(rgba(255,255,255,0.02)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,0.02)_1px,transparent_1px)] bg-[size:60px_60px]" />
      </div>

      <div className="relative flex min-h-screen items-center justify-center p-6">
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5 }}
          className="w-full max-w-xl rounded-3xl border border-white/10 bg-white/[0.04] p-8 backdrop-blur-2xl text-center space-y-6"
        >
          <div className="flex items-center justify-between text-sm text-left">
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
            <div className="p-3.5 rounded-2xl bg-gradient-to-r from-purple-500/15 via-indigo-500/10 to-blue-500/15 border border-purple-500/30 flex items-center justify-between text-xs text-left">
              <div className="flex items-center gap-2.5">
                <div className="p-1.5 rounded-xl bg-purple-500/20 text-purple-300">
                  <Sparkles className="h-4 w-4" />
                </div>
                <div>
                  <span className="font-bold text-white uppercase tracking-wider">{selectedPlan} PLAN REQUEST</span>
                  <p className="text-white/60 text-[11px] mt-0.5">
                    {isInvitation
                      ? "Requesting a one-time event invitation website license."
                      : "Requesting a Creator or Studio workspace plan."}
                  </p>
                </div>
              </div>
              <span className="px-2.5 py-1 rounded-full bg-emerald-500/20 text-emerald-300 font-bold text-[10px] uppercase border border-emerald-500/40">
                Invitation Only
              </span>
            </div>
          )}

          <div className="inline-flex items-center gap-2 text-[11px] uppercase tracking-widest text-white/40">
            <ShieldCheck className="h-3.5 w-3.5 text-[#5B7FFF]" /> Platform Registration
          </div>
          
          <div className="space-y-2">
            <h2 className="text-3xl font-semibold tracking-tight text-white font-display">Account Creation is Invitation-Only</h2>
            <p className="text-sm text-white/50 leading-relaxed max-w-md mx-auto">
              To guarantee performance and support SLAs, Ryzion accounts are currently created manually by our administration. Please email us with your details to receive your access credentials.
            </p>
          </div>

          {isInvitation ? (
            <div className="p-5 rounded-2xl bg-white/[0.02] border border-white/5 space-y-4 text-xs text-left">
              <h3 className="font-semibold text-white">Please include in your request:</h3>
              <ul className="space-y-2 text-white/60 list-disc list-inside">
                <li>Bride & Groom Name / Event Name</li>
                <li>Event Date</li>
                <li>Preferred Domain / Slug URL (e.g. riyaz-wed)</li>
                <li>Primary Email Address for Workspace Owner</li>
                <li>Selected Plan (Individual Standard or Premium)</li>
              </ul>
            </div>
          ) : (
            <div className="p-5 rounded-2xl bg-white/[0.02] border border-white/5 space-y-4 text-xs text-left">
              <h3 className="font-semibold text-white">Please include in your request:</h3>
              <ul className="space-y-2 text-white/60 list-disc list-inside">
                <li>Your Business / Studio Name</li>
                <li>Preferred Plan (Creator or Studio)</li>
                <li>Primary Email Address for Workspace Owner</li>
                <li>Expected Monthly Event Volume</li>
              </ul>
            </div>
          )}

          <div className="flex flex-col gap-3 pt-2">
            {isInvitation ? (
              <a
                href={`mailto:sales@ryzion.site?subject=Request Ryzion Event Invitation - ${selectedPlan ? selectedPlan + ' Plan' : 'Individual Website'}&body=Hello Ryzion team,%0A%0AI would like to request registration for a one-time event invitation website.%0A%0AEvent / Couple Name: %0AEvent Date: %0APreferred Domain / Slug: %0AEmail Address: %0APreferred Plan: ${selectedPlan || 'Premium'}`}
                className="w-full rounded-xl bg-white hover:bg-white/90 text-black py-3.5 text-xs font-bold shadow-lg transition-all"
              >
                Email Registration Details
              </a>
            ) : (
              <a
                href={`mailto:sales@ryzion.site?subject=Request Ryzion Workspace - ${selectedPlan ? selectedPlan + ' Plan' : 'Business OS'}&body=Hello Ryzion team,%0A%0AI would like to request account registration for my event studio/business.%0A%0AStudio Name: %0AEmail Address: %0APreferred Plan: ${selectedPlan || 'Creator / Studio'}%0AExpected Event Volume: `}
                className="w-full rounded-xl bg-white hover:bg-white/90 text-black py-3.5 text-xs font-bold shadow-lg transition-all"
              >
                Email Registration Details
              </a>
            )}
            
            <Link
              to="/login"
              className="w-full rounded-xl border border-white/10 hover:bg-white/5 py-3.5 text-xs font-bold text-white transition-all block"
            >
              Sign In to Existing Workspace
            </Link>
          </div>

          <div className="text-[10px] text-white/30 pt-4">
            Ryzion support will respond within 24 hours with your dashboard configuration.
          </div>
        </motion.div>
      </div>
    </div>
  );
}
