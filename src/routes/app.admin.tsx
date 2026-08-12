import { createFileRoute } from "@tanstack/react-router";
import { AdminPanel } from "@/components/ryzion-app/admin";

export const Route = createFileRoute("/app/admin")({
  head: () => ({ meta: [{ title: "Platform Administration Console · Ryzion OS" }] }),
  component: AdminPanel,
});
