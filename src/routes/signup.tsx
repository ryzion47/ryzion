import { createFileRoute, redirect } from "@tanstack/react-router";
import { SignUpPage } from "@/components/ryzion-app/signup";
import { getHostname, detectDomainContext, getDomainUrl, shouldUseSubdomains } from "../lib/domain";

// Keep these optional and leave them undefined when absent. Giving them ""
// defaults makes the router serialize `?plan=X&billing=&storage=`, which no
// longer matches the incoming URL, and every /signup link then answers 307 to
// its own normalized form.
type SignupSearch = {
  plan?: string;
  billing?: string;
  storage?: string;
  // Referral or influencer-coupon code, normally arriving via /r/:code. Prefills the form's
  // code field; whether it is worth anything is entirely the server's call at checkout.
  code?: string;
};

export const Route = createFileRoute("/signup")({
  // Read on the server as well as the client. Reading window.location.search
  // during render instead made SSR fall back to the STUDIO default, so every
  // /signup?plan=… link server-rendered "Studio Plan · ₹13482/year" and only
  // flipped to the real plan after hydration — which also threw a hydration
  // mismatch on every plan-specific signup link.
  validateSearch: (search: Record<string, unknown>): SignupSearch => ({
    plan: typeof search.plan === "string" ? search.plan : undefined,
    billing: typeof search.billing === "string" ? search.billing : undefined,
    storage: typeof search.storage === "string" ? search.storage : undefined,
    code: typeof search.code === "string" ? search.code : undefined,
  }),
  beforeLoad: ({ context }) => {
    const host = getHostname(context?.host);
    const domainContext = detectDomainContext(host);

    if (shouldUseSubdomains(host) && domainContext !== "login") {
      const loginUrl = getDomainUrl("login", host);
      const redirectTo = typeof window !== "undefined" ? window.location.href : "";
      const redirectParam = redirectTo ? `?redirectTo=${encodeURIComponent(redirectTo)}` : "";
      throw redirect({ href: `${loginUrl}/signup${redirectParam}` });
    }
  },
  head: () => ({ meta: [{ title: "Sign up · Ryzion OS" }] }),
  component: SignUpPage,
});
