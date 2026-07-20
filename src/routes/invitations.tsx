import { createFileRoute, Outlet, useLocation, useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Layout, useSessionUser } from "@/components/ryzion-app/shell";
import { getInvitationAccount } from "@/lib/invitation.functions";
import { Loader2 } from "lucide-react";

export const Route = createFileRoute("/invitations")({
  component: InvitationsLayout,
});

function InvitationsLayout() {
  const location = useLocation();
  const rawPath = location.pathname;
  // Normalize trailing slash to match sidebar links
  const path = rawPath.replace(/\/$/, "");

  const { user } = useSessionUser();

  const getAccount = useServerFn(getInvitationAccount);
  const { data: account, isLoading } = useQuery({
    queryKey: ["invitation-account", user?.id],
    queryFn: async () => {
      try {
        return await getAccount({ data: user?.id });
      } catch {
        return {
          id: "demo-invitation-id",
          user_id: user?.id || "demo-user",
          bride_name: "Asha",
          groom_name: "Rohan",
          event_date: "2026-11-20",
          slug: "asha-weds-rohan",
          story: "Our beautiful journey together.",
          venue_address: "Taj Palace, New Delhi",
          created_at: new Date().toISOString(),
        };
      }
    },
    enabled: !!user,
  });

  const getSubrouteTitle = (pathname: string) => {
    if (pathname.endsWith("/templates")) return "Template Designs";
    if (pathname.endsWith("/builder")) return "Website Builder";
    if (pathname.endsWith("/gallery")) return "Wedding Gallery";
    if (pathname.endsWith("/guests")) return "Wedding Guests";
    if (pathname.endsWith("/rsvp")) return "RSVP Responses";
    if (pathname.endsWith("/publish")) return "Publish Invitation";
    if (pathname.endsWith("/billing")) return "Billing & Invoices";
    if (pathname.endsWith("/profile")) return "Wedding Profile";
    return "Dashboard";
  };

  const title = getSubrouteTitle(path);
  const coupleTitle = account ? `${account.bride_name} ❤️ ${account.groom_name}` : "Wedding";

  return (
    <Layout activePath={path} breadcrumb={[coupleTitle, title]}>
      {isLoading ? (
        <div className="min-h-[50vh] grid place-items-center">
          <Loader2 className="h-6 w-6 animate-spin opacity-50 text-rose-400" />
        </div>
      ) : (
        <Outlet />
      )}
    </Layout>
  );
}
