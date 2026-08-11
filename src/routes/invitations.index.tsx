import { createFileRoute } from "@tanstack/react-router";
import { InvitationDashboard } from "@/components/ryzion-app/invitation-views";

export const Route = createFileRoute("/invitations/")({
  head: () => ({ meta: [{ title: "Dashboard — Ryzion OS Wedding" }] }),
  component: InvitationDashboard,
});
