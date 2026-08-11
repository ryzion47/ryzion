import { createFileRoute } from "@tanstack/react-router";
import { InvitationBuilder } from "@/components/ryzion-app/invitation-views";
import { z } from "zod";

const builderSearchSchema = z.object({
  previewTemplate: z.string().optional(),
});

export const Route = createFileRoute("/invitations/builder")({
  validateSearch: (search) => builderSearchSchema.parse(search),
  head: () => ({ meta: [{ title: "Builder — Ryzion OS Wedding" }] }),
  component: InvitationBuilder,
});
