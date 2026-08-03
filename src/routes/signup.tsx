import { createFileRoute, redirect } from "@tanstack/react-router";
import { SignUpPage } from "@/components/ryzion-app/signup";
import { getHostname, detectDomainContext, getDomainUrl, isProductionDomain } from "../lib/domain";

export const Route = createFileRoute("/signup")({
  beforeLoad: ({ context }) => {
    const host = getHostname(context?.host);
    const domainContext = detectDomainContext(host);

    if (isProductionDomain(host) && domainContext !== "login") {
      const loginUrl = getDomainUrl("login");
      const redirectTo = typeof window !== "undefined" ? window.location.href : "";
      const redirectParam = redirectTo ? `?redirectTo=${encodeURIComponent(redirectTo)}` : "";
      throw redirect({ href: `${loginUrl}/signup${redirectParam}` });
    }
  },
  head: () => ({ meta: [{ title: "Sign up · Ryzion" }] }),
  component: SignUpPage,
});
