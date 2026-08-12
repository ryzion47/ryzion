import { useEffect, useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { performRoleBasedRedirect } from "../lib/domain";
import { Loader2 } from "lucide-react";
import { motion } from "motion/react";

import { z } from "zod";

const authCallbackSearchSchema = z.object({
  code: z.string().optional(),
  redirectTo: z.string().optional(),
  error: z.string().optional(),
  error_description: z.string().optional(),
});

export const Route = createFileRoute("/auth/callback")({
  validateSearch: (search) => authCallbackSearchSchema.parse(search),
  head: () => ({
    meta: [{ title: "Authenticating · Ryzion OS" }, { name: "robots", content: "noindex" }],
  }),
  component: AuthCallbackPage,
});

function AuthCallbackPage() {
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;

    async function handleSession() {
      try {
        if (typeof window !== "undefined") {
          const params = new URLSearchParams(window.location.search);
          const code = params.get("code");
          const errorParam = params.get("error");
          const errorDesc = params.get("error_description");

          if (errorParam || errorDesc) {
            if (mounted) setError(errorDesc || errorParam || "Failed to authenticate.");
            return;
          }

          if (code) {
            // Manually exchange PKCE code for session
            const {
              data: { session },
              error: exchangeErr,
            } = await supabase.auth.exchangeCodeForSession(code);
            if (exchangeErr) {
              if (mounted) setError(exchangeErr.message);
              return;
            }
            if (session?.user) {
              await performRoleBasedRedirect(session.user.id, navigate);
              return;
            }
          }
        }

        const {
          data: { session },
          error: sessionErr,
        } = await supabase.auth.getSession();

        if (sessionErr) {
          if (mounted) setError(sessionErr.message);
          return;
        }

        if (session?.user) {
          await performRoleBasedRedirect(session.user.id, navigate);
        } else {
          const {
            data: { subscription },
          } = supabase.auth.onAuthStateChange(async (event, currentSession) => {
            if ((event === "SIGNED_IN" || event === "INITIAL_SESSION") && currentSession?.user) {
              subscription.unsubscribe();
              await performRoleBasedRedirect(currentSession.user.id, navigate);
            }
          });

          // Timeout after 8 seconds of no session detection
          setTimeout(() => {
            if (mounted) {
              setError("Authentication timed out. Please try logging in again.");
              setTimeout(() => navigate({ to: "/login" }), 3000);
            }
          }, 8000);
        }
      } catch (err: any) {
        if (mounted) setError(err?.message || "Failed to authenticate.");
      }
    }

    handleSession();

    return () => {
      mounted = false;
    };
  }, [navigate]);

  return (
    <main className="min-h-screen bg-[#0a0a0f] text-white flex items-center justify-center px-4 relative overflow-hidden">
      {/* Background gradients */}
      <div className="pointer-events-none absolute inset-0">
        <div className="absolute -top-40 left-1/3 h-[600px] w-[600px] rounded-full bg-[radial-gradient(closest-side,rgba(74,91,224,0.15),transparent)]" />
        <div className="absolute bottom-0 right-0 h-[500px] w-[500px] rounded-full bg-[radial-gradient(closest-side,rgba(127,69,218,0.12),transparent)]" />
      </div>

      <motion.div
        initial={{ opacity: 0, scale: 0.95 }}
        animate={{ opacity: 1, scale: 1 }}
        className="w-full max-w-md rounded-2xl border border-white/10 bg-white/[0.02] p-8 text-center backdrop-blur-2xl relative z-10"
      >
        {!error ? (
          <div className="flex flex-col items-center gap-4">
            <Loader2 className="h-10 w-10 animate-spin text-[#737FEA]" />
            <h1 className="text-xl font-semibold tracking-tight text-white/95">
              Completing authentication...
            </h1>
            <p className="text-sm text-white/60">
              Please wait while we set up your workspace session.
            </p>
          </div>
        ) : (
          <div className="flex flex-col items-center gap-4">
            <div className="h-12 w-12 rounded-full bg-red-500/10 border border-red-500/20 flex items-center justify-center text-red-400 text-xl font-bold">
              !
            </div>
            <h1 className="text-xl font-semibold tracking-tight text-red-400">
              Authentication Error
            </h1>
            <p className="text-sm text-white/60">{error}</p>
            <button
              onClick={() => navigate({ to: "/login" })}
              className="mt-2 text-sm text-[#737FEA] hover:underline"
            >
              Back to Login
            </button>
          </div>
        )}
      </motion.div>
    </main>
  );
}
