import { createFileRoute } from "@tanstack/react-router";
import { VendorPortalPage } from "@/components/ryzion-app/vendor-portal";
export const Route = createFileRoute("/app/vendor")({
  head: () => ({ meta: [{ title: "Vendor Portal · Ryzion" }] }),
  component: VendorPortalPage,
});
