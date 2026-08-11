import { createFileRoute } from "@tanstack/react-router";
import { AnalyticsPage } from "@/components/ryzion-app/analytics";
export const Route = createFileRoute("/app/analytics")({
  head: () => ({ meta: [{ title: "Analytics · Ryzion OS" }] }),
  component: AnalyticsPage,
});
