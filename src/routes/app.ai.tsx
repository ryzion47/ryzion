import { createFileRoute } from "@tanstack/react-router";
import { AIPage } from "@/components/ryzion-app/ai";
export const Route = createFileRoute("/app/ai")({
  head: () => ({ meta: [{ title: "AI Copilot · Ryzion OS" }] }),
  component: AIPage,
});
