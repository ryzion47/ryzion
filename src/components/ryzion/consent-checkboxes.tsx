import * as React from "react";
import { CONSENT_PURPOSES, type ConsentPurpose } from "@/lib/consent";

/**
 * Per-purpose consent checkboxes.
 *
 * Three properties this component exists to guarantee, because each one is a place
 * the product got it wrong before:
 *
 *   1. Every box starts UNTICKED. DPDP s.6(1) consent needs "a clear affirmative
 *      action"; a pre-ticked box is the absence of one. The guest face-scan flow
 *      shipped with `useState(true)`, which is the failure this component prevents
 *      structurally rather than by review.
 *   2. One box per purpose. A single "I agree to everything" tick cannot be
 *      specific, and cannot be withdrawn per purpose the way s.6(4) requires.
 *   3. Optional purposes are visibly optional and never block submission. Bundling
 *      marketing into a required tick makes the required consent conditional, which
 *      s.6(1) forbids.
 *
 * State is a plain record so the caller owns it and can send it straight to
 * `recordConsent` — including the `false` entries, which are as much a record as the
 * `true` ones.
 */

export type ConsentState = Partial<Record<ConsentPurpose, boolean>>;

/** Seeds state with every purpose explicitly false. Never true. */
export function initialConsentState(purposes: ConsentPurpose[]): ConsentState {
  return Object.fromEntries(purposes.map((p) => [p, false])) as ConsentState;
}

/** Whether every `required: true` purpose has been affirmatively ticked. */
export function requiredConsentsGiven(purposes: ConsentPurpose[], state: ConsentState): boolean {
  return purposes.every((p) => !CONSENT_PURPOSES[p].required || state[p] === true);
}

/** Shape `recordConsent` expects — grants and refusals alike. */
export function toDecisions(purposes: ConsentPurpose[], state: ConsentState) {
  return purposes.map((p) => ({ purpose: p, granted: state[p] === true }));
}

type Tone = "light" | "dark" | "site";

const TONES = {
  light: {
    label: "text-black/70",
    detail: "text-black/45",
    box: "border-black/25 text-[#4A5BE0] focus-visible:ring-[#4A5BE0]/40",
    optional: "text-black/35",
  },
  dark: {
    label: "text-white/75",
    detail: "text-white/40",
    box: "border-white/25 bg-transparent text-[#4A5BE0] focus-visible:ring-[#4A5BE0]/50",
    optional: "text-white/30",
  },
  // Invitation websites: follow the site theme's own colours (--site-text / --site-muted /
  // --site-primary), so consent text stays readable on light and dark templates alike.
  site: {
    label: "text-[color:color-mix(in_srgb,var(--site-text)_85%,transparent)]",
    detail: "text-[color:var(--site-muted)]",
    box: "border-[color:color-mix(in_srgb,var(--site-text)_35%,transparent)] bg-transparent accent-[color:var(--site-primary)] focus-visible:ring-[color:var(--site-primary)]",
    optional: "text-[color:var(--site-muted)]",
  },
} as const;

export function ConsentCheckboxes({
  purposes,
  value,
  onChange,
  tone = "dark",
  idPrefix = "consent",
  disabled = false,
}: {
  purposes: ConsentPurpose[];
  value: ConsentState;
  onChange: (next: ConsentState) => void;
  tone?: Tone;
  /** Distinguishes instances when two consent groups share a page. */
  idPrefix?: string;
  disabled?: boolean;
}) {
  const t = TONES[tone];

  return (
    <div className="space-y-3">
      {purposes.map((purpose) => {
        const spec = CONSENT_PURPOSES[purpose];
        const id = `${idPrefix}-${purpose}`;
        const detailId = `${id}-detail`;
        return (
          <div key={purpose} className="flex items-start gap-2.5">
            <input
              id={id}
              type="checkbox"
              // Controlled, and the caller's initial state is always false — see
              // initialConsentState. Never `defaultChecked`.
              checked={value[purpose] === true}
              onChange={(e) => onChange({ ...value, [purpose]: e.target.checked })}
              disabled={disabled}
              // Named directly, not only through <label htmlFor>: with the id repeated on a page
              // (the same form rendered twice) screen readers announced these boxes as just "on".
              aria-label={`${spec.label}${spec.required ? "" : " (optional)"}`}
              aria-describedby={detailId}
              className={`mt-0.5 h-4 w-4 shrink-0 cursor-pointer rounded border focus-visible:ring-2 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-40 ${t.box}`}
            />
            <label htmlFor={id} className="cursor-pointer select-none">
              <span className={`block text-[12.5px] leading-snug ${t.label}`}>
                {spec.label}
                {spec.required ? (
                  <span aria-hidden="true" className="ml-1 text-[#4A5BE0]">
                    *
                  </span>
                ) : (
                  <span className={`ml-1.5 text-[10px] uppercase tracking-wider ${t.optional}`}>
                    Optional
                  </span>
                )}
              </span>
              <span
                id={detailId}
                className={`mt-0.5 block text-[11px] leading-relaxed ${t.detail}`}
              >
                {spec.description}
              </span>
            </label>
          </div>
        );
      })}
    </div>
  );
}

/**
 * The line that turns a checkbox into informed consent: where to read the notice,
 * and how to change your mind. s.5 requires the notice to say how to withdraw and
 * how to complain — a tick with no route back is not withdrawable in practice.
 */
export function ConsentFootnote({ tone = "dark" }: { tone?: Tone }) {
  const t = TONES[tone];
  return (
    <p className={`text-[10.5px] leading-relaxed ${t.detail}`}>
      Read our{" "}
      <a href="/privacy" className="underline underline-offset-2">
        Privacy Notice
      </a>
      . You can withdraw any consent at any time via our{" "}
      <a href="/data-request" className="underline underline-offset-2">
        data rights form
      </a>
      , and withdrawing is as easy as giving it.
    </p>
  );
}
