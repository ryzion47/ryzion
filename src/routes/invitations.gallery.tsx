import { createFileRoute } from "@tanstack/react-router";
import { InvitationGallery } from "@/components/ryzion-app/invitation-views";

export const Route = createFileRoute("/invitations/gallery")({
  head: () => ({ meta: [{ title: "Gallery — Ryzion OS Wedding" }] }),
  component: InvitationGallery,
});
