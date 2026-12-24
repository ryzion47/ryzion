import { createFileRoute } from "@tanstack/react-router";
import { CRMContent } from "@/components/ryzion-app/crm";
import { Layout } from "@/components/ryzion-app/shell";

function CRMPage() {
  return (
    <Layout activePath="/app/crm" breadcrumb={["CRM", "Pipeline"]}>
      <CRMContent />
    </Layout>
  );
}

export type CrmSearch = { lead?: string };

export const Route = createFileRoute("/app/crm")({
  // ?lead=<id> opens that lead's panel; the ⌘K search links here (ISSUE-050).
  validateSearch: (search: Record<string, unknown>): CrmSearch => ({
    lead: typeof search.lead === "string" ? search.lead : undefined,
  }),
  head: () => ({
    meta: [
      { title: "CRM — Ryzion OS Studio" },
      {
        name: "description",
        content:
          "Pipeline kanban, lead list, AI-scored insights and split-view drawer for wedding studio CRM.",
      },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: CRMPage,
});
