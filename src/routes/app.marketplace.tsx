import { createFileRoute } from "@tanstack/react-router";
import { MarketplacePage } from "@/components/ryzion-app/marketplace";
export const Route = createFileRoute("/app/marketplace")({
  head: () => ({ meta: [{ title: "Marketplace · Ryzion OS" }] }),
  component: MarketplacePage,
});
