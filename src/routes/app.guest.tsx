import { createFileRoute } from "@tanstack/react-router";
import { GuestPortalPage } from "@/components/ryzion-app/guest-portal";
export const Route = createFileRoute("/app/guest")({
  head: () => ({ meta: [{ title: "Guest Portal · Ryzion OS" }] }),
  component: GuestPortalPage,
});
