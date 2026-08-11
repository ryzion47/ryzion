import { createFileRoute } from "@tanstack/react-router";
import { InvitationRsvp } from "@/components/ryzion-app/invitation-views";

export const Route = createFileRoute("/invitations/rsvp")({
  head: () => ({ meta: [{ title: "RSVPs — Ryzion OS Wedding" }] }),
  component: InvitationRsvp,
});
