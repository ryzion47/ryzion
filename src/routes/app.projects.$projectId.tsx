import { createFileRoute } from "@tanstack/react-router";
import { ProjectDetailsPage } from "@/components/ryzion-app/project-details";

const PROJECT_TABS = [
  "overview",
  "schedule",
  "quote",
  "deliverables",
  "payments",
  "photos",
  "team",
  "calendar",
] as const;
export type ProjectTab = (typeof PROJECT_TABS)[number];

export const Route = createFileRoute("/app/projects/$projectId")({
  // ?tab=photos opens that tab; the ⌘K search links photo folders here (ISSUE-050).
  validateSearch: (search: Record<string, unknown>): { tab?: ProjectTab } => ({
    tab: (PROJECT_TABS as readonly string[]).includes(search.tab as string)
      ? (search.tab as ProjectTab)
      : undefined,
  }),
  head: () => ({ meta: [{ title: "Project Details · Ryzion OS Studio" }] }),
  component: ProjectDetailsPage,
});
