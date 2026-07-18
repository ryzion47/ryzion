import { createFileRoute } from "@tanstack/react-router";
import { AdminPage } from "@/components/ryzion-app/admin";

export const Route = createFileRoute("/app/admin")({
  head: () => ({ meta: [{ title: "Admin · Ryzion Platform" }] }),
  component: AdminPage,
});
