import { createFileRoute } from "@tanstack/react-router";
import { PricingPage } from "@/components/ryzion/PricingPage";

export const Route = createFileRoute("/pricing")({
  head: () => ({
    meta: [
      { title: "Pricing & Calculator · Ryzion OS" },
      {
        name: "description",
        content:
          "Configure the perfect plan for your event operations. Pay per event or choose a subscription with extra high-speed storage and add-ons.",
      },
    ],
  }),
  component: PricingPage,
});
