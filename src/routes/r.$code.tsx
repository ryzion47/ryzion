import { createFileRoute, redirect } from "@tanstack/react-router";
import { trackShareCodeClick } from "@/lib/influencer-coupon.functions";

/**
 * /r/:code — the short, shareable link behind every referral and influencer campaign.
 *
 * An influencer posts ryzionos.com/r/ANJALI-4KQ7M2; this counts the tap and forwards to
 * /signup with the code already filled in. It is the only writer of clicks_count on either
 * influencer_coupons or referral_codes — before this route, referral_codes.clicks_count
 * existed but nothing ever moved it.
 *
 * Public and unauthenticated by design, and it never reveals anything: an unknown code
 * redirects to /signup exactly like a live one, so the endpoint cannot be used to discover
 * which codes exist or what they are worth. The signup form is what tells the visitor
 * whether their code was accepted, after the server has priced it.
 *
 * The counter is best-effort. A failed bump must never strand a visitor who clicked an
 * influencer's link, so any error is swallowed and the redirect happens regardless.
 */
export const Route = createFileRoute("/r/$code")({
  loader: async ({ params }) => {
    const code = String(params.code ?? "")
      .trim()
      .toUpperCase();

    if (code) {
      try {
        await trackShareCodeClick({ data: { code } });
      } catch {
        // Analytics only — never block the redirect on it.
      }
    }

    // `throw redirect` in the loader keeps this server-side, so the visitor lands on
    // /signup?code=… directly instead of flashing an empty page first.
    throw redirect({ to: "/signup", search: code ? { code } : {}, replace: true });
  },
  // Never rendered — the loader always redirects. Present because the router requires a
  // component for the route to exist.
  component: () => null,
});
