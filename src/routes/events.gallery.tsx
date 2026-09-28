import { createFileRoute } from "@tanstack/react-router";
import { PublicGuestGallery } from "@/components/ryzion-app/public-guest-gallery";

export const Route = createFileRoute("/events/gallery")({
  head: () => ({
    meta: [
      { title: "Event Photo Gallery — Ryzion OS" },
      { name: "description", content: "Scan your face to unlock and download your photos." },
    ],
  }),
  component: () => <PublicGuestGallery />,
});
