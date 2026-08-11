import { createFileRoute } from "@tanstack/react-router";
import { WelcomeSelectionPage } from "@/components/ryzion-app/welcome";

export const Route = createFileRoute("/app/welcome")({
  head: () => ({ meta: [{ title: "Welcome — Ryzion OS" }] }),
  component: WelcomeSelectionPage,
});
