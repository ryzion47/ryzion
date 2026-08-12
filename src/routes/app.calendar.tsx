import { createFileRoute } from "@tanstack/react-router";
import { CalendarPage } from "@/components/ryzion-app/calendar";

export const Route = createFileRoute("/app/calendar")({
  head: () => ({ meta: [{ title: "Calendar · Ryzion OS Studio" }] }),
  component: CalendarPage,
});
