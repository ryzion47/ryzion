import { useEffect } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { AppShell } from "@/components/ryzion-app/shell";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/app/")({
  head: () => ({
    meta: [
      { title: "Ryzion OS Studio — App Redesign Reference" },
      {
        name: "description",
        content:
          "Live redesign reference for the Ryzion OS studio workspace: sidebar, command palette, KPI bento, pipeline, activity, and tables.",
      },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: AppShellRoute,
});

function AppShellRoute() {
  const navigate = useNavigate();
  useEffect(() => {
    let active = true;
    (async () => {
      const { data: s } = await supabase.auth.getSession();
      const uid = s.session?.user?.id;
      if (!uid) return;
      const [{ data: p }, { data: roles }] = await Promise.all([
        supabase.from("profiles").select("onboarded_at,user_type").eq("id", uid).maybeSingle(),
        supabase.from("user_roles").select("role").eq("user_id", uid),
      ]);
      const isSuperadmin = (roles ?? []).some((r: any) => r.role === "superadmin");
      // Staff join an existing, already-onboarded workspace — onboarding is the owner's
      // first-run flow, so a staff account must never be sent through it even though its
      // profile has no onboarded_at of its own.
      const isStaff = (roles ?? []).some((r: any) => r.role === "staff");
      if (active) {
        if (isSuperadmin) {
          navigate({ to: "/app/admin" });
        } else if (!p?.user_type) {
          navigate({ to: "/app/welcome" });
        } else if (p?.user_type === "INVITATION") {
          navigate({ to: "/invitations" });
        } else if (!p?.onboarded_at && !isStaff) {
          navigate({ to: "/app/onboarding" });
        }
      }
    })();
    return () => {
      active = false;
    };
  }, [navigate]);
  return <AppShell />;
}
