import { createFileRoute } from "@tanstack/react-router";
import { PortfolioEditor } from "@/components/ryzion-app/portfolio-editor";

export const Route = createFileRoute("/app/portfolio")({
  head: () => ({ meta: [{ title: "Portfolio Site · Ryzion OS" }] }),
  component: PortfolioEditor,
});
