import { track as vercelTrack } from "@vercel/analytics";

/**
 * Thin wrapper over Vercel Web Analytics (cookieless, privacy-first, first-party).
 *
 * The <Analytics /> component is mounted in __root.tsx. On localhost and in preview/dev the Vercel
 * script is a deliberate no-op (it only reports from a production Vercel deployment), so nothing
 * ships or records here. Vercel Analytics is cookieless and stores no personal data, so it does
 * not require the cookie-consent banner — keep it that way by never passing PII (emails, names,
 * ids) as event properties. Use low-cardinality tags only (plan name, business type, etc.).
 *
 * `track()` swallows every error so a broken analytics call can never take down a page.
 */
export function track(
  event: string,
  props?: Record<string, string | number | boolean>,
): void {
  if (typeof window === "undefined") return;
  try {
    vercelTrack(event, props);
  } catch {
    /* analytics must never throw into product code */
  }
}
