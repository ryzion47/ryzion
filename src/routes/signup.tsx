import { createFileRoute } from "@tanstack/react-router";
import { SignUpPage } from "@/components/ryzion-app/signup";

export const Route = createFileRoute("/signup")({
  head: () => ({ meta: [{ title: "Sign up · Ryzion" }] }),
  component: SignUpPage,
});
