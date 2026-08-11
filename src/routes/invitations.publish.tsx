import { createFileRoute } from "@tanstack/react-router";
import { InvitationPublish } from "@/components/ryzion-app/invitation-views";

export const Route = createFileRoute("/invitations/publish")({
  head: () => ({ meta: [{ title: "Publish — Ryzion OS Wedding" }] }),
  component: InvitationPublish,
});
