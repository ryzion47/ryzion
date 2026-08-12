import { createFileRoute } from "@tanstack/react-router";
import { FinancePage } from "@/components/ryzion-app/finance";

export const Route = createFileRoute("/app/finance/")({
  head: () => ({ meta: [{ title: "Finance · Invoices & Payments · Ryzion OS" }] }),
  component: FinancePage,
});
