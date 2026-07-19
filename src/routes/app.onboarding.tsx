import { createFileRoute } from "@tanstack/react-router";
import { OnboardingWizard } from "@/components/ryzion-app/onboarding";

export const Route = createFileRoute("/app/onboarding")({
  head: () => ({
    meta: [
      { title: "Welcome — Ryzion Studio" },
      {
        name: "description",
        content:
          "Set up your Ryzion workspace: company type, role, services and default sales pipeline.",
      },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: OnboardingWizard,
});
