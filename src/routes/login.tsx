import { createFileRoute } from "@tanstack/react-router";
import { LoginPage } from "@/components/ryzion-app/login";

export const Route = createFileRoute("/login")({
  head: () => ({ meta: [{ title: "Sign in · Ryzion" }] }),
  component: LoginPage,
});
