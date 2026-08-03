import { createFileRoute, redirect } from "@tanstack/react-router";
import { SignUpPage } from "@/components/ryzion-app/signup";
import { getHostname, detectDomainContext, getDomainUrl } from "../lib/domain";

export const Route = createFileRoute("/signup")({
  beforeLoad: () => {
    const host = getHostname();
    const context = detectDomainContext(host);
    const isLocal = host === "localhost" || host === "127.0.0.1";

    if (context !== "login" && !isLocal && !host.endsWith(".vercel.app")) {
      const loginUrl = getDomainUrl("login");
      const redirectTo = typeof window !== "undefined" ? window.location.href : "";
      const redirectParam = redirectTo ? `?redirectTo=${encodeURIComponent(redirectTo)}` : "";
      throw redirect({ href: `${loginUrl}/signup${redirectParam}` });
    }
  },
  head: () => ({ meta: [{ title: "Sign up · Ryzion" }] }),
  component: SignUpPage,
});
