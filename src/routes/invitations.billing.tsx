import { createFileRoute } from "@tanstack/react-router";
import { InvitationBilling } from "@/components/ryzion-app/invitation-views";

export const Route = createFileRoute("/invitations/billing")({
  head: () => ({ meta: [{ title: "Billing — Ryzion OS Wedding" }] }),
  component: InvitationBilling,
});
