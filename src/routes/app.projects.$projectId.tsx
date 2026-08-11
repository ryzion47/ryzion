import { createFileRoute } from "@tanstack/react-router";
import { ProjectDetailsPage } from "@/components/ryzion-app/project-details";

export const Route = createFileRoute("/app/projects/$projectId")({
  head: () => ({ meta: [{ title: "Project Details · Ryzion OS Studio" }] }),
  component: ProjectDetailsPage,
});
