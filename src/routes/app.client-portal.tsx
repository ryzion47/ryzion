import { createFileRoute } from "@tanstack/react-router";
import { ClientPortalPage } from "@/components/ryzion-app/client-portal";

export const Route = createFileRoute("/app/client-portal")({
  head: () => ({ meta: [{ title: "Client Portal · Ryzion OS" }] }),
  component: ClientPortalPage,
});
