import { createFileRoute } from "@tanstack/react-router";
import { TasksPage } from "@/components/ryzion-app/tasks";
export const Route = createFileRoute("/app/tasks")({
  head: () => ({ meta: [{ title: "Tasks · Ryzion OS" }] }),
  component: TasksPage,
});
