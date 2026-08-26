import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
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
 * caller's role server-side and mounts AdminPanel only for a real superadmin.
 *
 * Failure handling matters as much as the check: the access call runs with the user's Supabase
 * session, and a stale/expired token makes it reject or hang. So the deny path fires EXACTLY ONCE
 * (a ref guards against re-runs and double toasts), redirects with `replace` so Back doesn't loop
 * you here, and a watchdog timeout bounces you to /app if the check never resolves — no more
 * infinite spinner. Defence in depth — the server fns remain the real authority.
 */
function AdminRoute() {
  const navigate = useNavigate();
  const [allowed, setAllowed] = useState(false);
  const handled = useRef(false);

  useEffect(() => {
    let active = true;

    const deny = (reason: "forbidden" | "error") => {
      if (!active || handled.current) return;
      handled.current = true;
      toast.error(
        reason === "error"
          ? "Couldn’t verify admin access — please sign in again."
          : "Platform Administration access required",
      );
      navigate({ to: "/app", replace: true });
    };

    // Watchdog: if the access check hasn't resolved in 8s (stale token, network), stop spinning.
    const watchdog = setTimeout(() => deny("error"), 8000);

    adminCheckAccess()
      .then((res) => {
        if (!active || handled.current) return;
        clearTimeout(watchdog);
        if (res.allowed) {
          handled.current = true;
          setAllowed(true);
        } else {
          deny("forbidden");
        }
      })
      .catch(() => {
        clearTimeout(watchdog);
        deny("error");
      });

    return () => {
      active = false;
      clearTimeout(watchdog);
    };
  }, [navigate]);

  if (!allowed) {
    return (
      <div className="grid min-h-screen place-items-center bg-background">
        <Loader2 className="h-6 w-6 animate-spin opacity-50" />
      </div>
    );
  }

  return <AdminPanel />;
}
