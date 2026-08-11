import { createFileRoute } from "@tanstack/react-router";
import { StoragePage } from "@/components/ryzion-app/storage";
export const Route = createFileRoute("/app/storage")({
  head: () => ({ meta: [{ title: "Storage · Ryzion OS" }] }),
  component: StoragePage,
});
