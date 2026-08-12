import { createFileRoute } from "@tanstack/react-router";
import { TeamPage } from "@/components/ryzion-app/team";
export const Route = createFileRoute("/app/team")({
  head: () => ({ meta: [{ title: "Team · Staff, Payroll, Attendance · Ryzion OS" }] }),
  component: TeamPage,
});
