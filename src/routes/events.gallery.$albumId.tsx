import { createFileRoute } from "@tanstack/react-router";
import { PublicGuestGallery } from "@/components/ryzion-app/public-guest-gallery";

export const Route = createFileRoute("/events/gallery/$albumId")({
  head: () => ({
    meta: [
      { title: "Event Photo Gallery — Ryzion OS" },
      { name: "description", content: "Scan your face to unlock and download your photos." },
    ],
  }),
  component: PublicAlbumRoute,
});

function PublicAlbumRoute() {
  const { albumId } = Route.useParams();
  return <PublicGuestGallery albumId={albumId} />;
}
