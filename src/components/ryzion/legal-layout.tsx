import type { ReactNode } from "react";
import { Nav } from "./nav";
import { Footer } from "./rest";
import { getContactEmail } from "@/lib/env";

/**
 * Shared chrome for the policy pages (/privacy, /terms, /security, /dpa).
 *
 * These exist to be *read* — by customers, by enterprise buyers doing diligence,
 * and by Google's OAuth reviewer — so the type is set for reading rather than for
 * marketing: one measure, generous leading, no animation on entry.
 */

/**
 * Marks a fact that must be confirmed by the company before these pages are
 * submitted anywhere. Renders visibly rather than silently, so an unfilled value
 * cannot quietly ship as though it were real.
 */
export function Fill({ children }: { children: ReactNode }) {
  return (
    <mark className="rounded bg-amber-200 px-1.5 py-0.5 font-medium text-amber-950 not-italic">
      [FILL: {children}]
    </mark>
  );
}

/**
 * Banner marking a document whose wording has been drafted but not yet cleared by a
 * qualified Indian data-protection lawyer.
 *
 * Rendered visibly, for the same reason `Fill` is: a compliance document that *looks*
 * finished is more dangerous than one that admits it is not, because nobody chases
 * the review. Delete the prop from the page once counsel has signed the text off —
 * that deletion is the record that it happened.
 */
export function UnderLegalReview({ children }: { children?: ReactNode }) {
  return (
    <div className="mt-8 rounded-xl border border-amber-300 bg-amber-50 p-4 text-[13.5px] leading-relaxed text-amber-950">
      <p className="font-semibold">Draft — pending legal review</p>
      <p className="mt-1.5">
        {children ??
          "This document has been drafted against the Digital Personal Data Protection Act, 2023 but has not been reviewed by a qualified Indian data-protection practitioner. Do not treat it as legal advice, and do not rely on it in a customer contract or a regulatory filing until that review is complete."}
      </p>
    </div>
  );
}

/**
 * The company mailbox, as a live link. Policies name a real, monitored inbox
 * rather than role addresses like privacy@ or security@ that would bounce.
 */
export function ContactEmail() {
  const email = getContactEmail();
  return <a href={`mailto:${email}`}>{email}</a>;
}

export function LegalPage({
  title,
  updated,
  summary,
  underReview,
  children,
}: {
  title: string;
  /** ISO date of the last substantive revision. */
  updated: string;
  /** One plain-language sentence on what this document covers. */
  summary: string;
  /** Renders the pending-legal-review banner above the body. Remove once signed off. */
  underReview?: boolean;
  children: ReactNode;
}) {
  return (
    <div className="min-h-screen bg-white text-black antialiased selection:bg-[#4A5BE0]/20">
      <Nav />
      <main className="mx-auto max-w-3xl px-6 pt-16 pb-28">
        <p className="text-[11px] font-medium tracking-[0.28em] text-black/40 uppercase">Legal</p>
        <h1 className="mt-4 text-4xl font-semibold tracking-[-0.035em] sm:text-5xl">{title}</h1>
        <p className="mt-5 text-[17px] leading-relaxed text-black/60">{summary}</p>
        <p className="mt-6 border-t border-black/10 pt-6 text-[13px] text-black/45">
          Last updated{" "}
          {new Date(updated).toLocaleDateString("en-GB", {
            day: "numeric",
            month: "long",
            year: "numeric",
          })}
        </p>

        {underReview && <UnderLegalReview />}

        <div className="legal-prose mt-12 space-y-10">{children}</div>
      </main>
      <Footer />
    </div>
  );
}

export function Section({
  id,
  heading,
  children,
}: {
  id: string;
  heading: string;
  children: ReactNode;
}) {
  return (
    <section
      id={id}
      className="scroll-mt-24 border-t border-black/10 pt-10 first:border-0 first:pt-0"
    >
      <h2 className="text-[22px] font-semibold tracking-[-0.02em]">{heading}</h2>
      <div className="mt-4 space-y-4 text-[15.5px] leading-[1.75] text-black/70">{children}</div>
    </section>
  );
}
