import { createFileRoute } from "@tanstack/react-router";
import { InvitationTemplates } from "@/components/ryzion-app/invitation-views";

export const Route = createFileRoute("/invitations/templates")({
  head: () => ({ meta: [{ title: "Templates — Ryzion OS Wedding" }] }),
  component: InvitationTemplates,
});
