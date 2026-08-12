import { createFileRoute } from "@tanstack/react-router";
import { InvitesPage } from "@/components/ryzion-app/invites";
export const Route = createFileRoute("/app/invites")({
  head: () => ({ meta: [{ title: "Invitations · Ryzion OS" }] }),
  component: InvitesPage,
});
