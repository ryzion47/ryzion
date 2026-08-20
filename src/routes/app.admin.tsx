import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";

import { AdminPanel } from "@/components/ryzion-app/admin";
import { adminCheckAccess } from "@/lib/platform-admin.functions";

export const Route = createFileRoute("/app/admin")({
  head: () => ({ meta: [{ title: "Platform Administration Console · Ryzion OS" }] }),
  component: AdminRoute,
});

/**
 * Superadmin gate for the Platform Administration Console.
 *
 * The /app boundary only confirms a session, so a signed-in NON-admin who typed /app/admin used to
 * see the whole console shell paint before every data call failed with "Forbidden". Nothing leaked
 * (the server fns each enforce assertSuperAdmin), but the chrome was visible. This checks the
 * caller's role server-side and mounts AdminPanel only for a real superadmin; anyone else is sent
 * back to /app with a notice. Defence in depth — the server fns remain the real authority.
 */
function AdminRoute() {
  const navigate = useNavigate();
  const [state, setState] = useState<"checking" | "allowed" | "denied">("checking");

  useEffect(() => {
    let active = true;
    adminCheckAccess()
      .then((res) => {
        if (!active) return;
        if (res.allowed) {
          setState("allowed");
        } else {
          setState("denied");
          toast.error("Platform Administration access required");
          navigate({ to: "/app" });
        }
      })
      .catch(() => {
        if (!active) return;
        setState("denied");
        toast.error("Platform Administration access required");
        navigate({ to: "/app" });
      });
    return () => {
      active = false;
    };
  }, [navigate]);

  if (state !== "allowed") {
    return (
      <div className="grid min-h-screen place-items-center bg-background">
        <Loader2 className="h-6 w-6 animate-spin opacity-50" />
      </div>
    );
  }

  return <AdminPanel />;
}
