import { createFileRoute } from "@tanstack/react-router";
import { ProjectsPage } from "@/components/ryzion-app/projects";

export const Route = createFileRoute("/app/projects/")({
  head: () => ({ meta: [{ title: "Projects · Ryzion OS Studio" }] }),
  component: ProjectsPage,
});
