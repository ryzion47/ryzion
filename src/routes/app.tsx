import { createFileRoute, Outlet, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";

import { supabase } from "@/integrations/supabase/client";
import { getDomainUrl, shouldUseSubdomains } from "@/lib/domain";
import { UploadProvider } from "@/components/ryzion-app/upload-context";

/**
 * Auth boundary for every /app/* route.
 *
 * Previously each page relied on the Layout component in shell.tsx to redirect,
 * which meant any route not wrapped in Layout (for example /app/admin) rendered
 * its full shell to an anonymous visitor before the server functions rejected the
 * data calls. Nothing leaked, because the server side holds, but the UI painted.
 *
 * This gates rendering on a confirmed session, so protected pages never mount
 * without one. Server functions remain the real authority — this is defence in
 * depth, not a replacement for them.
 */
export const Route = createFileRoute("/app")({
  component: AppAuthBoundary,
});

function AppAuthBoundary() {
  const navigate = useNavigate();
  const [checked, setChecked] = useState(false);
  const [authed, setAuthed] = useState(false);

  useEffect(() => {
    let active = true;

    const redirectToLogin = () => {
      const host = typeof window !== "undefined" ? window.location.hostname : "ryzionos.com";
      if (shouldUseSubdomains(host)) {
        const loginUrl = getDomainUrl("login", host);
        window.location.href = `${loginUrl}/login?redirectTo=${encodeURIComponent(window.location.href)}`;
      } else {
        // Same-origin, so carry a relative path rather than a full URL — narrower
        // than the cross-subdomain branch above and accepted by isValidRedirect().
        // Without this, signing in dropped you on the default page instead of the
        // page you originally asked for.
        const target =
          typeof window !== "undefined"
            ? window.location.pathname + window.location.search
            : undefined;
        navigate({ to: "/login", search: target ? { redirectTo: target } : undefined });
      }
    };

    supabase.auth.getSession().then(({ data }) => {
      if (!active) return;
      setAuthed(!!data.session);
      setChecked(true);
      if (!data.session) redirectToLogin();
    });

    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      if (!active) return;
      setAuthed(!!session);
      if (event === "SIGNED_OUT") redirectToLogin();
    });

    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
  }, [navigate]);

  if (!checked || !authed) {
    return (
      <div className="grid min-h-screen place-items-center bg-background">
        <Loader2 className="h-6 w-6 animate-spin opacity-50" />
      </div>
    );
  }

  // UploadProvider lives here (the persistent /app layout), above the per-page shells, so photo
  // upload progress keeps running and stays visible when the user navigates between modules.
  return (
    <UploadProvider>
      <Outlet />
    </UploadProvider>
  );
}
