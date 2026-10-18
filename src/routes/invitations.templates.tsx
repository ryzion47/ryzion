import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { InvitationTemplates } from "@/components/ryzion-app/invitation-views";

const templatesSearchSchema = z.object({
  /** 2 applies the chosen design to Invitation Pro's second website; absent means website 1. */
  site: z.coerce.number().int().min(1).max(2).optional().catch(undefined),
});

export const Route = createFileRoute("/invitations/templates")({
  validateSearch: (search) => templatesSearchSchema.parse(search),
  head: () => ({ meta: [{ title: "Templates — Ryzion OS" }] }),
  component: InvitationTemplates,
});
