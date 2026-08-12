import { useEffect, useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { performRoleBasedRedirect } from "../lib/domain";
import { Loader2, CheckCircle2, AlertTriangle } from "lucide-react";
import { motion } from "motion/react";

export const Route = createFileRoute("/verify-email")({
  head: () => ({
    meta: [{ title: "Verifying Email · Ryzion OS" }, { name: "robots", content: "noindex" }],
  }),
  component: VerifyEmailPage,
});

function VerifyEmailPage() {
  const navigate = useNavigate();
  const [status, setStatus] = useState<"verifying" | "success" | "error">("verifying");
  const [message, setMessage] = useState("We're confirming your email address.");

  useEffect(() => {
    async function checkAuth() {
      try {
        const {
          data: { session },
          error,
        } = await supabase.auth.getSession();
        if (error) {
          setStatus("error");
          setMessage(error.message);
          return;
        }

        if (session?.user) {
          setStatus("success");
          setMessage("Email confirmed! Redirecting to workspace.");
          setTimeout(() => performRoleBasedRedirect(session.user.id, navigate), 2000);
        } else {
          setStatus("verifying");
          setMessage("Waiting for verification token validation...");
        }
      } catch (err: any) {
        setStatus("error");
        setMessage(err?.message || "Failed to verify email.");
      }
    }
    checkAuth();
  }, [navigate]);

  return (
    <main className="min-h-screen bg-[#0a0a0f] text-white flex items-center justify-center px-4 relative overflow-hidden">
      <div className="pointer-events-none absolute inset-0">
        <div className="absolute -top-40 left-1/3 h-[600px] w-[600px] rounded-full bg-[radial-gradient(closest-side,rgba(74,91,224,0.15),transparent)]" />
        <div className="absolute bottom-0 right-0 h-[500px] w-[500px] rounded-full bg-[radial-gradient(closest-side,rgba(127,69,218,0.12),transparent)]" />
      </div>

      <motion.div
        initial={{ opacity: 0, scale: 0.95 }}
        animate={{ opacity: 1, scale: 1 }}
        className="w-full max-w-md rounded-2xl border border-white/10 bg-white/[0.02] p-8 text-center backdrop-blur-2xl relative z-10"
      >
        <div className="flex flex-col items-center gap-4">
          {status === "verifying" && (
            <>
              <Loader2 className="h-10 w-10 animate-spin text-[#737FEA]" />
              <h1 className="text-xl font-semibold tracking-tight text-white/95">
                Confirming your email...
              </h1>
            </>
          )}
          {status === "success" && (
            <>
              <CheckCircle2 className="h-12 w-12 text-emerald-400" />
              <h1 className="text-xl font-semibold tracking-tight text-emerald-400">
                Email Verified
              </h1>
            </>
          )}
          {status === "error" && (
            <>
              <AlertTriangle className="h-12 w-12 text-rose-400" />
              <h1 className="text-xl font-semibold tracking-tight text-rose-400">
                Verification Error
              </h1>
            </>
          )}
          <p className="text-sm text-white/60">{message}</p>
          {(status === "error" || status === "verifying") && (
            <button
              onClick={() => navigate({ to: "/login" })}
              className="mt-2 text-sm text-[#737FEA] hover:underline hover:text-[#737FEA]/90"
            >
              Back to Login
            </button>
          )}
        </div>
      </motion.div>
    </main>
  );
}
