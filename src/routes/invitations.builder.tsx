import { createFileRoute } from "@tanstack/react-router";
import { InvitationBuilder } from "@/components/ryzion-app/invitation-views";
import { z } from "zod";

const builderSearchSchema = z.object({
  previewTemplate: z.string().optional(),
  /** 2 opens Invitation Pro's second website; absent means website 1. */
  site: z.coerce.number().int().min(1).max(2).optional().catch(undefined),
});

export const Route = createFileRoute("/invitations/builder")({
  validateSearch: (search) => builderSearchSchema.parse(search),
  head: () => ({ meta: [{ title: "Builder — Ryzion OS Wedding" }] }),
  component: InvitationBuilder,
});
