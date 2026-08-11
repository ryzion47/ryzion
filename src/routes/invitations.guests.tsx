import { createFileRoute } from "@tanstack/react-router";
import { InvitationGuests } from "@/components/ryzion-app/invitation-views";

export const Route = createFileRoute("/invitations/guests")({
  head: () => ({ meta: [{ title: "Guests — Ryzion OS Wedding" }] }),
  component: InvitationGuests,
});
