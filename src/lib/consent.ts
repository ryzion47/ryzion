/**
 * The consent vocabulary — shared by the UI that asks and the ledger that records.
 *
 * DPDP s.6(1) requires consent to be *specific*: one purpose, one decision. So this
 * file is a closed list of purposes rather than a free-text field, and every
 * checkbox in the product renders from an entry here. If a new feature needs a new
 * purpose, it gets added here first — which is the point, because that is the moment
 * someone has to write down what the data is actually for.
 *
 * Isomorphic on purpose: no server imports, so the same catalogue drives the form and
 * validates the write.
 */

/**
 * Version of the privacy notice the user was shown alongside the checkbox.
 *
 * Stamped into every consent receipt. s.6(3) puts the burden on us to prove what
 * notice accompanied a given consent, and "the current privacy page" is not proof —
 * the page changes. Bump this whenever the notice changes materially, and keep the
 * old text retrievable in git.
 */
export const NOTICE_VERSION = "2026-09-29";

export type ConsentPurpose =
  | "account_service"
  | "marketing_email"
  | "rsvp_processing"
  | "dietary_preference"
  | "face_recognition"
  | "analytics_cookies";

export type SubjectKind = "user" | "guest" | "client" | "lead" | "visitor";

export type PurposeSpec = {
  id: ConsentPurpose;
  /** Checkbox label. Written to be understood by the person ticking it, not by a lawyer. */
  label: string;
  /** The itemised description DPDP s.5 notice requires: what data, for what. */
  description: string;
  /**
   * Whether the transaction can proceed without it.
   *
   * s.6(1) "unconditional" means we may not bundle an unrelated purpose into a
   * required tick. Only purposes without which the requested service literally
   * cannot be delivered may be `required`.
   */
  required: boolean;
};

export const CONSENT_PURPOSES: Record<ConsentPurpose, PurposeSpec> = {
  account_service: {
    id: "account_service",
    label: "Create and run my Ryzion OS account",
    description:
      "Your name, email, phone number and business details, used to create your workspace, sign you in, and send service messages such as receipts and security alerts.",
    required: true,
  },
  marketing_email: {
    id: "marketing_email",
    label: "Send me product news and offers by email",
    description:
      "Your name and email, used to send occasional product updates and offers. Separate from service messages, and you can withdraw this at any time without losing access to anything.",
    required: false,
  },
  rsvp_processing: {
    id: "rsvp_processing",
    label: "Share my RSVP with the event hosts",
    description:
      "Your name and attendance response, shared with the couple or host running this event so they can plan numbers and seating.",
    required: true,
  },
  dietary_preference: {
    id: "dietary_preference",
    label: "Share my meal preference with the hosts",
    description:
      "Your meal choice (vegetarian, non-vegetarian, Jain, vegan), shared with the hosts for catering. This can indicate religious or dietary belief, so it is asked separately and is entirely optional.",
    required: false,
  },
  face_recognition: {
    id: "face_recognition",
    label: "Use my selfie to find photos of me",
    description:
      "A mathematical representation of your face, computed from the selfie you provide and compared against faces already indexed in this event's album, solely to show you the photos you appear in. Your selfie is processed to produce the comparison and is not added to the album.",
    required: true,
  },
  analytics_cookies: {
    id: "analytics_cookies",
    label: "Allow analytics and product measurement",
    description:
      "Pages you visit, device and browser type, and error diagnostics, used to understand which features are used and to fix faults. Never used to build an advertising profile.",
    required: false,
  },
};

/** Where the tick happened. Kept alongside the purpose so a receipt is reconstructible. */
export type CollectionPoint =
  "signup" | "rsvp_public_form" | "guest_face_scan" | "cookie_banner" | "data_request_form";

/** Purposes a given surface may legitimately ask about. Guards the server write. */
export const PURPOSES_BY_POINT: Record<CollectionPoint, ConsentPurpose[]> = {
  signup: ["account_service", "marketing_email"],
  rsvp_public_form: ["rsvp_processing", "dietary_preference"],
  guest_face_scan: ["face_recognition"],
  cookie_banner: ["analytics_cookies"],
  data_request_form: [],
};

export function isPurposeAllowedAt(point: CollectionPoint, purpose: ConsentPurpose): boolean {
  return PURPOSES_BY_POINT[point]?.includes(purpose) ?? false;
}

/**
 * Cookie the client sets once the banner has been answered.
 *
 * Readable by the server so SSR can decide whether to emit non-essential tags at all,
 * rather than shipping them and hoping a script blocks them after the fact.
 */
export const CONSENT_COOKIE = "ryzion_consent";

export type CookieConsentState = {
  analytics: boolean;
  /** ISO timestamp of the decision, so a stale consent can be re-asked. */
  decidedAt: string;
  noticeVersion: string;
};

/** How long a banner decision stands before we ask again. */
export const COOKIE_CONSENT_MAX_AGE_DAYS = 180;

export function parseCookieConsent(raw: string | null | undefined): CookieConsentState | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(decodeURIComponent(raw)) as Partial<CookieConsentState>;
    if (typeof parsed?.analytics !== "boolean" || !parsed.decidedAt) return null;
    // A decision made against an older notice is not a decision about this one.
    if (parsed.noticeVersion !== NOTICE_VERSION) return null;
    const age = Date.now() - new Date(parsed.decidedAt).getTime();
    if (!Number.isFinite(age) || age > COOKIE_CONSENT_MAX_AGE_DAYS * 86400_000) return null;
    return {
      analytics: parsed.analytics,
      decidedAt: parsed.decidedAt,
      noticeVersion: parsed.noticeVersion,
    };
  } catch {
    return null;
  }
}
