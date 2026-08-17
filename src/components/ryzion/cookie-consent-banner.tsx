import * as React from "react";
import {
  CONSENT_COOKIE,
  COOKIE_CONSENT_MAX_AGE_DAYS,
  NOTICE_VERSION,
  parseCookieConsent,
  type CookieConsentState,
} from "@/lib/consent";

/**
 * Consent gate for non-essential trackers.
 *
 * The important half of this file is not the banner — it is `analyticsAllowed()` and
 * the fact that nothing non-essential is allowed to read state any other way. A
 * banner that records a preference nobody checks is theatre, and that is the usual
 * failure mode of these things.
 *
 * "Reject" is a first-class button of equal weight to "Accept". Under DPDP s.6(1)
 * consent must be free; a dialogue where refusal takes three clicks through a
 * "Manage preferences" sub-panel is not a free choice, whatever the copy says.
 *
 * Note on scope: as of this commit the app's analytics and error reporting (PostHog,
 * Sentry, Better Stack) all run SERVER-side from `src/lib/observability/adapters.server.ts`
 * — there is no browser tag to block. This banner therefore governs (a) any future
 * client-side tag, which must call `analyticsAllowed()` before loading, and (b) the
 * consent signal the server can read from the cookie. See DPDP_PROGRESS.md open item
 * OI-4 for the server-side half, which is NOT yet wired.
 */

function readConsentCookie(): CookieConsentState | null {
  if (typeof document === "undefined") return null;
  const match = document.cookie.split("; ").find((c) => c.startsWith(`${CONSENT_COOKIE}=`));
  return parseCookieConsent(match?.slice(CONSENT_COOKIE.length + 1));
}

function writeConsentCookie(state: CookieConsentState) {
  const value = encodeURIComponent(JSON.stringify(state));
  const maxAge = COOKIE_CONSENT_MAX_AGE_DAYS * 86400;
  // Lax rather than Strict: the banner decision must survive arriving from an
  // external link, which is how most visitors land. Not HttpOnly — the client has to
  // read it to decide whether to load a tag at all.
  document.cookie = `${CONSENT_COOKIE}=${value}; path=/; max-age=${maxAge}; SameSite=Lax${
    location.protocol === "https:" ? "; Secure" : ""
  }`;
}

/**
 * The one question any non-essential tracker must ask before it loads.
 *
 * Returns false when undecided. Defaulting to "allowed until refused" would make the
 * banner decorative — the tag would already have fired by the time anyone clicked.
 */
export function analyticsAllowed(): boolean {
  return readConsentCookie()?.analytics === true;
}

/** Lets the privacy page reopen the banner so a decision can be changed. */
export function reopenConsentBanner() {
  window.dispatchEvent(new CustomEvent("ryzion:consent-reopen"));
}

export function CookieConsentBanner() {
  // Starts closed and stays closed through SSR: the server cannot know what the
  // cookie says at render time, and a banner that flashes on every navigation for
  // people who already answered is its own dark pattern.
  const [open, setOpen] = React.useState(false);

  React.useEffect(() => {
    if (!readConsentCookie()) setOpen(true);
    const reopen = () => setOpen(true);
    window.addEventListener("ryzion:consent-reopen", reopen);
    return () => window.removeEventListener("ryzion:consent-reopen", reopen);
  }, []);

  const decide = React.useCallback((analytics: boolean) => {
    writeConsentCookie({
      analytics,
      decidedAt: new Date().toISOString(),
      noticeVersion: NOTICE_VERSION,
    });
    setOpen(false);

    // Mirror the decision into the durable ledger. Fire-and-forget: a visitor's
    // choice must apply immediately whether or not the write lands, and the cookie
    // is what actually gates the tag.
    void import("@/lib/consent.functions")
      .then(({ recordConsent }) =>
        recordConsent({
          data: {
            collectionPoint: "cookie_banner",
            subjectKind: "visitor",
            decisions: [{ purpose: "analytics_cookies", granted: analytics }],
          },
        }),
      )
      .catch(() => {
        /* never surface a ledger failure to a visitor */
      });
  }, []);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="false"
      aria-labelledby="consent-banner-title"
      className="fixed inset-x-0 bottom-0 z-[100] border-t border-white/10 bg-black/95 backdrop-blur-sm"
    >
      <div className="mx-auto flex max-w-5xl flex-col gap-4 px-6 py-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="max-w-2xl">
          <p id="consent-banner-title" className="text-[13px] font-medium text-white">
            Cookies and analytics
          </p>
          <p className="mt-1 text-[12px] leading-relaxed text-white/55">
            We use strictly necessary cookies to sign you in and keep the service secure — those
            cannot be turned off. Separately, we would like to measure how the product is used so we
            can fix what is broken. That part is entirely your choice, and saying no changes nothing
            about how the service works for you. Details in our{" "}
            <a href="/privacy" className="underline underline-offset-2 hover:text-white">
              Privacy Notice
            </a>
            .
          </p>
        </div>
        {/* Equal visual weight, reject listed first. */}
        <div className="flex shrink-0 gap-2.5">
          <button
            type="button"
            onClick={() => decide(false)}
            className="rounded-full border border-white/20 px-5 py-2 text-[12.5px] font-medium text-white/80 transition-colors hover:border-white/40 hover:text-white"
          >
            Reject analytics
          </button>
          <button
            type="button"
            onClick={() => decide(true)}
            className="rounded-full border border-white/20 px-5 py-2 text-[12.5px] font-medium text-white/80 transition-colors hover:border-white/40 hover:text-white"
          >
            Allow analytics
          </button>
        </div>
      </div>
    </div>
  );
}
