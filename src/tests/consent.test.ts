import { describe, it, expect } from "vitest";
import {
  CONSENT_PURPOSES,
  NOTICE_VERSION,
  PURPOSES_BY_POINT,
  COOKIE_CONSENT_MAX_AGE_DAYS,
  isPurposeAllowedAt,
  parseCookieConsent,
  type ConsentPurpose,
} from "../lib/consent";
import {
  initialConsentState,
  requiredConsentsGiven,
  toDecisions,
} from "../components/ryzion/consent-checkboxes";

/**
 * These test the DPDP invariants, not the rendering. The face-scan flow shipped with a
 * pre-ticked biometric consent box; the point of the shared helpers is to make that state
 * unreachable, and the point of these tests is that it stays unreachable.
 */

describe("consent purpose catalogue", () => {
  it("marks only service-essential purposes as required", () => {
    // s.6(1) "unconditional": an optional purpose bundled into a required tick makes the
    // required consent conditional on the optional one.
    expect(CONSENT_PURPOSES.marketing_email.required).toBe(false);
    expect(CONSENT_PURPOSES.dietary_preference.required).toBe(false);
    expect(CONSENT_PURPOSES.analytics_cookies.required).toBe(false);
  });

  it("gives every purpose an itemised description for the s.5 notice", () => {
    for (const spec of Object.values(CONSENT_PURPOSES)) {
      expect(spec.label.length).toBeGreaterThan(0);
      expect(spec.description.length).toBeGreaterThan(40);
    }
  });

  it("keeps marketing separate from the account purpose at signup", () => {
    expect(PURPOSES_BY_POINT.signup).toContain("account_service");
    expect(PURPOSES_BY_POINT.signup).toContain("marketing_email");
  });
});

describe("initialConsentState", () => {
  it("never seeds a purpose as granted", () => {
    const all = Object.keys(CONSENT_PURPOSES) as ConsentPurpose[];
    const state = initialConsentState(all);
    for (const purpose of all) {
      expect(state[purpose]).toBe(false);
    }
    expect(Object.values(state).some(Boolean)).toBe(false);
  });

  it("leaves biometric consent unticked in particular", () => {
    expect(initialConsentState(["face_recognition"]).face_recognition).toBe(false);
  });
});

describe("requiredConsentsGiven", () => {
  const purposes: ConsentPurpose[] = ["rsvp_processing", "dietary_preference"];

  it("blocks submission until the required purpose is affirmatively ticked", () => {
    expect(requiredConsentsGiven(purposes, initialConsentState(purposes))).toBe(false);
  });

  it("does not require the optional purpose", () => {
    expect(
      requiredConsentsGiven(purposes, { rsvp_processing: true, dietary_preference: false }),
    ).toBe(true);
  });

  it("is not satisfied by the optional purpose alone", () => {
    expect(
      requiredConsentsGiven(purposes, { rsvp_processing: false, dietary_preference: true }),
    ).toBe(false);
  });
});

describe("toDecisions", () => {
  it("records refusals as well as grants", () => {
    // "They refused" and "we never asked" must not look identical in the ledger.
    const decisions = toDecisions(["rsvp_processing", "dietary_preference"], {
      rsvp_processing: true,
      dietary_preference: false,
    });
    expect(decisions).toEqual([
      { purpose: "rsvp_processing", granted: true },
      { purpose: "dietary_preference", granted: false },
    ]);
  });

  it("treats an untouched purpose as a refusal, never as absent", () => {
    expect(toDecisions(["marketing_email"], {})).toEqual([
      { purpose: "marketing_email", granted: false },
    ]);
  });
});

describe("isPurposeAllowedAt", () => {
  it("permits a purpose only at a surface that displays its notice", () => {
    expect(isPurposeAllowedAt("guest_face_scan", "face_recognition")).toBe(true);
    expect(isPurposeAllowedAt("rsvp_public_form", "rsvp_processing")).toBe(true);
  });

  it("rejects a purpose asserted from an unrelated surface", () => {
    // A receipt manufactured for a purpose the surface never showed is a consent
    // record with no notice behind it.
    expect(isPurposeAllowedAt("cookie_banner", "face_recognition")).toBe(false);
    expect(isPurposeAllowedAt("rsvp_public_form", "marketing_email")).toBe(false);
  });
});

describe("parseCookieConsent", () => {
  const encode = (v: unknown) => encodeURIComponent(JSON.stringify(v));

  it("returns null when nothing has been decided", () => {
    expect(parseCookieConsent(null)).toBeNull();
    expect(parseCookieConsent("")).toBeNull();
    expect(parseCookieConsent("not-json")).toBeNull();
  });

  it("reads a fresh decision of either polarity", () => {
    const now = new Date().toISOString();
    expect(
      parseCookieConsent(encode({ analytics: true, decidedAt: now, noticeVersion: NOTICE_VERSION }))
        ?.analytics,
    ).toBe(true);
    expect(
      parseCookieConsent(
        encode({ analytics: false, decidedAt: now, noticeVersion: NOTICE_VERSION }),
      )?.analytics,
    ).toBe(false);
  });

  it("discards a decision made against an older notice", () => {
    // Consent to the old wording is not consent to the new wording.
    expect(
      parseCookieConsent(
        encode({
          analytics: true,
          decidedAt: new Date().toISOString(),
          noticeVersion: "1999-01-01",
        }),
      ),
    ).toBeNull();
  });

  it("expires a decision older than the maximum age, so we ask again", () => {
    const stale = new Date(
      Date.now() - (COOKIE_CONSENT_MAX_AGE_DAYS + 1) * 86_400_000,
    ).toISOString();
    expect(
      parseCookieConsent(
        encode({ analytics: true, decidedAt: stale, noticeVersion: NOTICE_VERSION }),
      ),
    ).toBeNull();
  });

  it("rejects a malformed decision rather than assuming consent", () => {
    expect(
      parseCookieConsent(encode({ analytics: "yes", decidedAt: new Date().toISOString() })),
    ).toBeNull();
    expect(parseCookieConsent(encode({ decidedAt: new Date().toISOString() }))).toBeNull();
  });
});
