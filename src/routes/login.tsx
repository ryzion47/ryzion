import { createFileRoute, redirect } from "@tanstack/react-router";
import { LoginPage } from "@/components/ryzion-app/login";
import { getHostname, detectDomainContext, getDomainUrl, isProductionDomain } from "../lib/domain";

export const Route = createFileRoute("/login")({
  beforeLoad: ({ context }) => {
    const host = getHostname(context?.host);
    const domainContext = detectDomainContext(host);
    
    throw new Error(`DEBUG INFO: host='${host}' | isProd=${isProductionDomain(host)} | domainContext='${domainContext}'`);

    if (isProductionDomain(host) && domainContext !== "login") {
      const loginUrl = getDomainUrl("login");
      const redirectTo = typeof window !== "undefined" ? window.location.href : "";
      const redirectParam = redirectTo ? `?redirectTo=${encodeURIComponent(redirectTo)}` : "";
      throw redirect({ href: `${loginUrl}/login${redirectParam}` });
    }
  },
  head: () => ({ meta: [{ title: "Sign in · Ryzion" }] }),
  component: LoginPage,
});
