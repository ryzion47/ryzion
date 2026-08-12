import { createFileRoute } from "@tanstack/react-router";
import { InvitationProfile } from "@/components/ryzion-app/invitation-views";

export const Route = createFileRoute("/invitations/profile")({
  head: () => ({ meta: [{ title: "Profile — Ryzion OS Wedding" }] }),
  component: InvitationProfile,
});
