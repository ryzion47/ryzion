import { useEffect } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { getDomainUrl } from "../lib/domain";
import { Loader2 } from "lucide-react";
import { motion } from "motion/react";

export const Route = createFileRoute("/logout")({
  head: () => ({
    meta: [
      { title: "Signing out · Ryzion" },
      { name: "robots", content: "noindex" }
    ],
  }),
  component: LogoutPage,
});

function LogoutPage() {
  const navigate = useNavigate();

  useEffect(() => {
    async function performSignOut() {
      try {
        await supabase.auth.signOut();
      } catch (err) {
        console.error("Error signing out:", err);
      } finally {
        const loginUrl = getDomainUrl("login", window.location.hostname);
        window.location.href = `${loginUrl}/login`;
      }
    }
    performSignOut();
  }, [navigate]);

  return (
    <main className="min-h-screen bg-[#0a0a0f] text-white flex items-center justify-center px-4 relative overflow-hidden">
      {/* Background gradients */}
      <div className="pointer-events-none absolute inset-0">
        <div className="absolute -top-40 left-1/3 h-[600px] w-[600px] rounded-full bg-[radial-gradient(closest-side,rgba(91,127,255,0.15),transparent)]" />
        <div className="absolute bottom-0 right-0 h-[500px] w-[500px] rounded-full bg-[radial-gradient(closest-side,rgba(168,85,247,0.12),transparent)]" />
      </div>

      <motion.div
        initial={{ opacity: 0, scale: 0.95 }}
        animate={{ opacity: 1, scale: 1 }}
        className="w-full max-w-md rounded-2xl border border-white/10 bg-white/[0.02] p-8 text-center backdrop-blur-2xl relative z-10"
      >
        <div className="flex flex-col items-center gap-4">
          <Loader2 className="h-10 w-10 animate-spin text-[#5B7FFF]" />
          <h1 className="text-xl font-semibold tracking-tight text-white/95">Signing you out...</h1>
          <p className="text-sm text-white/60">
            Clearing your secure workspace session.
          </p>
        </div>
      </motion.div>
    </main>
  );
}
