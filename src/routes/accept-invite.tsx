import { createFileRoute } from "@tanstack/react-router";
import { AcceptInvitePage } from "@/components/ryzion-app/accept-invite";

type InviteSearch = {
  token: string;
};

export const Route = createFileRoute("/accept-invite")({
  validateSearch: (search: Record<string, unknown>): InviteSearch => ({
    token: (search.token as string) || "",
  }),
  head: () => ({ meta: [{ title: "Accept Invitation · Ryzion OS" }] }),
  component: AcceptInvitePage,
});
