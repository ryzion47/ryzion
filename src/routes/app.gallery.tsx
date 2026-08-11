import { createFileRoute } from "@tanstack/react-router";
import { GalleryPage } from "@/components/ryzion-app/gallery";

export const Route = createFileRoute("/app/gallery")({
  head: () => ({ meta: [{ title: "Gallery · Ryzion OS Studio" }] }),
  component: GalleryPage,
});
