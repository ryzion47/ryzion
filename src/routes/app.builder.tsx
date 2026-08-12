import { createFileRoute } from "@tanstack/react-router";
import { BuilderPage } from "@/components/ryzion-app/builder";

export const Route = createFileRoute("/app/builder")({
  head: () => ({ meta: [{ title: "Website Builder · Ryzion OS" }] }),
  component: BuilderPage,
});
