import { createFileRoute } from "@tanstack/react-router";
import { SettingsPage } from "@/components/ryzion-app/settings";
export const Route = createFileRoute("/app/settings")({
  head: () => ({ meta: [{ title: "Settings · Ryzion OS" }] }),
  component: SettingsPage,
});
