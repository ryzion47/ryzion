import { createFileRoute } from "@tanstack/react-router";
import { InvitationBuilder } from "@/components/ryzion-app/invitation-views";

export const Route = createFileRoute("/invitations/builder")({
  head: () => ({ meta: [{ title: "Builder — Ryzion Wedding" }] }),
  component: InvitationBuilder,
});
